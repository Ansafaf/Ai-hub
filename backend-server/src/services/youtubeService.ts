import type {
  Channel,
  ChannelResource,
  ListResponse,
  Video,
  VideoPage,
  VideoResource,
} from "../types/youtube.types.js";
import { limited, providerRequest, RequestCache, ServiceError } from "./integrations.js";

const videoId = /^[\w-]{11}$/;
const channelId = /^UC[\w-]{22}$/;
const token = /^[\w=-]{1,256}$/;
const pages = new RequestCache<VideoPage>(150, 600_000);
const videos = new RequestCache<Video>(300, 300_000);
const channels = new RequestCache<Channel>(100, 600_000);
const parts = "snippet,statistics,status";

function configured() {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) throw new ServiceError(503, "YouTube is not configured on this server.");
  return key;
}

// Only outgoing requests count against these per-process budgets.
const calls: number[] = [];
const searches: number[] = [];
function budget(queue: number[], maximum: number, windowMs: number) {
  const now = Date.now();
  while (queue.length && queue[0]! <= now - windowMs) queue.shift();
  if (queue.length >= maximum)
    throw new ServiceError(
      429,
      "YouTube request limit reached.",
      Math.max(1, Math.ceil((queue[0]! + windowMs - now) / 1000)),
    );
  queue.push(now);
}

async function list<T>(
  resource: "search" | "videos" | "channels" | "playlistItems",
  params: Record<string, string>,
) {
  const url = new URL("https://youtube.googleapis.com/youtube/v3/" + resource);
  url.search = new URLSearchParams(params).toString();
  return providerRequest(
    "youtube",
    url,
    { "X-Goog-Api-Key": configured() },
    async (body, status, retry) => {
      const data = JSON.parse(body);
      if (status !== 200) {
        const reason = data?.error?.errors?.[0]?.reason;
        if (["quotaExceeded", "dailyLimitExceeded"].includes(reason))
          limited("youtube", retry, 3600);
        if (["rateLimitExceeded", "userRateLimitExceeded"].includes(reason))
          limited("youtube", retry);
        if (reason === "invalidPageToken")
          throw new ServiceError(400, "This results page has expired.");
        if (status === 404) throw new ServiceError(404, "This YouTube resource is unavailable.");
        throw new ServiceError(502, "YouTube could not complete this request.");
      }
      if (
        !Array.isArray(data?.items) ||
        data.items.some((item: unknown) => !item || typeof item !== "object")
      )
        throw new Error("Invalid list");
      return data as ListResponse<T>;
    },
    () => {
      budget(calls, 60, 60_000);
      if (resource === "search") budget(searches, 100, 86_400_000);
    },
  );
}

function normalize(item: VideoResource): Video | null {
  const { snippet, statistics, status, id } = item;
  if (
    typeof id !== "string" ||
    !videoId.test(id) ||
    !snippet ||
    typeof snippet.channelId !== "string" ||
    !channelId.test(snippet.channelId) ||
    typeof snippet.title !== "string" ||
    typeof snippet.channelTitle !== "string" ||
    status?.embeddable !== true ||
    status.privacyStatus === "private" ||
    (status.uploadStatus && status.uploadStatus !== "processed")
  )
    return null;
  const thumbnails = snippet.thumbnails;
  const image = thumbnails?.medium?.url ?? thumbnails?.high?.url ?? thumbnails?.default?.url;
  const published = Date.parse(snippet.publishedAt ?? "");
  return {
    id,
    title: snippet.title,
    channelTitle: snippet.channelTitle,
    channelId: snippet.channelId,
    publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null,
    views:
      typeof statistics?.viewCount === "string" && /^\d+$/.test(statistics.viewCount)
        ? statistics.viewCount
        : null,
    thumbnail:
      image && /^https:\/\/(i\d*\.ytimg\.com|img\.youtube\.com)\//.test(image) ? image : null,
  };
}

function playable(items: VideoResource[]) {
  return items.map(normalize).filter((item) => item !== null);
}

async function details(ids: (string | undefined)[]) {
  const valid = [...new Set(ids.filter((id): id is string => !!id && videoId.test(id)))];
  if (!valid.length) return [];
  const data = await list<VideoResource>("videos", { part: parts, id: valid.join(",") });
  const byId = new Map(playable(data.items).map((item) => [item.id, item]));
  return valid.flatMap((id) => byId.get(id) ?? []);
}

function page(result: ListResponse<unknown>, items: Video[]): VideoPage {
  const { nextPageToken, prevPageToken } = result;
  return {
    items,
    ...(typeof nextPageToken === "string" && token.test(nextPageToken) && { nextPageToken }),
    ...(typeof prevPageToken === "string" && token.test(prevPageToken) && { prevPageToken }),
  };
}

export function searchVideos(q: string, pageToken: string) {
  if (q.length > 120 || (pageToken && !token.test(pageToken)))
    throw new ServiceError(400, "Invalid search or page token.");
  configured();
  return pages.get(JSON.stringify([q, pageToken]), async () => {
    const options = { maxResults: "12", ...(pageToken && { pageToken }) };
    if (!q) {
      const chart = await list<VideoResource>("videos", {
        ...options,
        part: parts,
        chart: "mostPopular",
      });
      return page(chart, playable(chart.items));
    }
    const matches = await list<{ id?: { videoId?: string } }>("search", {
      ...options,
      q,
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      videoSyndicated: "true",
    });
    return page(matches, await details(matches.items.map((item) => item.id?.videoId)));
  });
}

export function getVideo(id: string) {
  if (!videoId.test(id)) throw new ServiceError(400, "Invalid video ID.");
  configured();
  return videos.get(id, async () => {
    const [video] = await details([id]);
    if (!video) throw new ServiceError(404, "This video is unavailable for embedded playback.");
    return video;
  });
}

export function getChannel(id: string) {
  if (!channelId.test(id)) throw new ServiceError(400, "Invalid channel ID.");
  configured();
  return channels.get(id, async () => {
    const result = await list<ChannelResource>("channels", { id, part: "snippet,contentDetails" });
    const channel = result.items.find((entry) => entry.id === id);
    if (typeof channel?.snippet?.title !== "string" || !channel.snippet.title)
      throw new ServiceError(404, "This channel is unavailable.");
    const playlistId = channel.contentDetails?.relatedPlaylists?.uploads;
    let videos: Video[] = [];
    if (playlistId) {
      const uploads = await list<{ contentDetails?: { videoId?: string } }>("playlistItems", {
        playlistId,
        part: "contentDetails",
        maxResults: "7",
      });
      videos = await details(uploads.items.map((item) => item.contentDetails?.videoId));
    }
    return { id, title: channel.snippet.title, videos };
  });
}
