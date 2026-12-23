import { useEffect, useRef, useState } from "react";
import { Failure } from "./common/Content";

interface Player {
  destroy(): void;
}

interface PlayerAPI {
  Player: new (
    element: HTMLIFrameElement,
    options: {
      events: { onReady(): void; onError(event: { data: number }): void };
    },
  ) => Player;
}

declare global {
  interface Window {
    YT?: PlayerAPI;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let scriptReady: Promise<PlayerAPI> | undefined;
function loadPlayer() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (scriptReady) return scriptReady;
  scriptReady = new Promise<PlayerAPI>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      scriptReady = undefined;
      reject(new Error("YouTube player failed to load."));
    };
    const timer = setTimeout(fail, 12000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      if (window.YT?.Player) resolve(window.YT);
      else fail();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return scriptReady;
}

function playbackMessage(code: number) {
  if (code === 100) return "This video is private or no longer available.";
  if (code === 101 || code === 150) return "The owner has disabled embedded playback.";
  if (code === 153)
    return "YouTube could not identify the embedding site. Check your browser’s referrer settings.";
  return "YouTube couldn’t play this video here.";
}

export default function YouTubePlayer({ id, title }: { id: string; title: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const container = host.current!;
    let active = true;
    let player: Player | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const fail = (message: string) => {
      clearTimeout(timer);
      if (active) setError(message);
    };
    loadPlayer()
      .then((api) => {
        if (!active) return;
        const iframe = document.createElement("iframe");
        const params = new URLSearchParams({
          enablejsapi: "1",
          origin: location.origin,
          playsinline: "1",
        });
        iframe.src = "https://www.youtube.com/embed/" + id + "?" + params;
        iframe.title = title;
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.allow =
          "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
        iframe.allowFullscreen = true;
        iframe.className = "w-full h-full";
        container.append(iframe);
        timer = setTimeout(() => fail("The YouTube player timed out."), 15000);
        player = new api.Player(iframe, {
          events: {
            onReady: () => clearTimeout(timer),
            onError: ({ data }) => fail(playbackMessage(data)),
          },
        });
      })
      .catch(() =>
        fail("The YouTube player failed to load. Check your connection and browser settings."),
      );
    return () => {
      active = false;
      clearTimeout(timer);
      player?.destroy();
      container.replaceChildren();
    };
  }, [id, title, attempt]);
  return (
    <>
      <div ref={host} className="bg-black aspect-video min-h-[200px] rounded-xl overflow-hidden" />
      {error && (
        <div className="mt-4">
          <Failure
            error={error}
            retry={() => {
              setError("");
              setAttempt(attempt + 1);
            }}
          />
        </div>
      )}
    </>
  );
}
