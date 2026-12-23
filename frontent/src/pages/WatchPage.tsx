import { ArrowLeft } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Failure, Loading } from "../components/common/Content";
import { VideoGrid, VideoStats, YouTubeNotice } from "../components/VideoGrid";
import YouTubePlayer from "../components/YouTubePlayer";
import { useResource } from "../hooks/useResource";
import type { Channel, Video } from "../types/youtube";

function ChannelVideos({ video }: { video: Video }) {
  const { data, error, retry } = useResource<Channel>("/youtube/channels/" + video.channelId);
  const others = data?.videos.filter((item) => item.id !== video.id).slice(0, 6);
  if (others && !others.length) return null;
  return (
    <section className="mt-10 border-t border-line pt-8">
      <h2 className="text-xl font-semibold mb-5">More from {video.channelTitle}</h2>
      {error ? (
        <Failure error={error} retry={retry} />
      ) : !others ? (
        <Loading count={3} />
      ) : (
        <VideoGrid videos={others} />
      )}
    </section>
  );
}

export default function WatchPage() {
  const { videoId = "" } = useParams();
  const { search } = useLocation();
  const valid = /^[\w-]{11}$/.test(videoId);
  const { data, error, retry } = useResource<Video>(valid ? "/youtube/videos/" + videoId : null);
  return (
    <main className="max-w-5xl mx-auto px-5 pt-8">
      <Link
        className="inline-flex items-center gap-2 text-muted hover:text-ink mb-5"
        to={"/youtube" + search}
      >
        <ArrowLeft /> Back to YouTube videos
      </Link>
      {!valid ? (
        <p role="alert">Invalid YouTube video ID.</p>
      ) : error ? (
        <Failure error={error} retry={retry} />
      ) : !data ? (
        <Loading count={1} />
      ) : (
        <>
          <YouTubePlayer id={videoId} title={data.title} key={videoId} />
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-6 mb-3 break-words">
            {data.title}
          </h1>
          <p className="font-medium mb-1">{data.channelTitle}</p>
          <VideoStats video={data} />
          <ChannelVideos video={data} />
        </>
      )}
      <YouTubeNotice />
    </main>
  );
}
