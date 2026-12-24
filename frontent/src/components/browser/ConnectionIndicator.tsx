import type { Phase } from "../../hooks/useRemoteBrowser";
const labels = {
  idle: "Ready to start",
  starting: "Connecting",
  connected: "Connected",
  reconnecting: "Reconnecting…",
  closed: "Session ended",
  error: "Unavailable",
};

export default function ConnectionIndicator({ phase }: { phase: Phase }) {
  const color =
    phase === "connected"
      ? "bg-emerald-500"
      : phase === "error"
        ? "bg-red-500"
        : phase === "starting" || phase === "reconnecting"
          ? "bg-amber-500 motion-safe:animate-pulse"
          : "bg-muted";
  return (
    <span role="status" className="inline-flex gap-2 items-center text-xs text-muted">
      <span className={"size-2 rounded-full " + color} />
      {labels[phase]}
    </span>
  );
}
