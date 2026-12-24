import { LoaderCircle, MonitorPlay } from "lucide-react";
import type { Phase } from "../../hooks/useRemoteBrowser";

export default function BrowserLoadingScreen({
  phase,
  error,
  start,
  close,
  site = "demo",
}: {
  phase: Phase;
  error: string;
  start: () => void;
  close: () => void;
  site?: "demo" | "middle-east-eye";
}) {
  const busy = phase === "starting";
  return (
    <div className="hero grid place-items-center text-center p-8 min-h-[370px]">
      <div className="max-w-md">
        <span className="inline-flex p-4 rounded-2xl bg-violet-500/15 text-violet-500">
          {busy ? <LoaderCircle className="motion-safe:animate-spin" /> : <MonitorPlay />}
        </span>
        <h2 className="text-2xl font-semibold tracking-tight mt-5 mb-3">
          {busy
            ? "Starting Chromium…"
            : phase === "closed"
              ? "Session ended"
              : error
                ? "Connection failed"
                : site === "demo" ? "Explore the test site" : "Open Middle East Eye"}
        </h2>
        <p className="text-sm text-muted leading-relaxed mb-6" role={error ? "alert" : undefined}>
          {error ||
            (busy
              ? "Creating your private browser session."
              : site === "demo"
                ? "Use your mouse and keyboard to try a two-page site running in an isolated server browser. Enter sample text only."
                : "Open the website in an isolated browser session.")}
        </p>
        <button className={busy ? "secondary" : "primary"} onClick={busy ? close : start}>
          {busy ? "Cancel" : error ? "Try again" : "Start session"}
        </button>
      </div>
    </div>
  );
}
