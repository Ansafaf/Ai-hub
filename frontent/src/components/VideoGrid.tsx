import { Link, useLocation } from "react-router-dom";
import type { Video } from "../types/youtube";
import { Published, Thumbnail } from "./common/Content";

export function VideoStats({ video }: { video: Video }) {
  return (
    <p className="text-sm text-muted">
      {video.views !== null ? BigInt(video.views).toLocaleString() + " views · " : ""}
      <Published date={video.publishedAt} />
    </p>
  );
}

export function VideoGrid({ videos }: { videos: Video[] }) {
  const { search } = useLocation();
  return (
    <div className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((video) => (
        <Link
          key={video.id}
          to={"/youtube/watch/" + video.id + search}
          className="group space-y-1.5 min-w-0"
        >
          {video.thumbnail && <Thumbnail src={video.thumbnail} />}
          <h3 className="font-semibold text-base leading-snug break-words group-hover:underline mt-3">
            {video.title}
          </h3>
          <p className="text-sm text-muted break-words">{video.channelTitle}</p>
          <VideoStats video={video} />
        </Link>
      ))}
    </div>
  );
}

export function YouTubeNotice() {
  return (
    <footer className="border-t border-line mt-12 py-6 text-muted text-sm leading-6">
      AI Hub uses YouTube API Services. Video details come through the backend. Your browser
      contacts YouTube directly for thumbnails and playback. By using this feature you agree to the{" "}
      <a className="underline" href="https://www.youtube.com/t/terms">
        YouTube Terms of Service
      </a>
      . See the{" "}
      <a className="underline" href="https://policies.google.com/privacy">
        Google Privacy Policy
      </a>
      .
    </footer>
  );
}
