import type { Server } from "../../hooks/useServerStatus";
export default function ServerIndicator({ state }: { state: Server["state"] }) {
  const colors = {
    "Server Connected": "bg-emerald-400",
    "Unable to verify": "bg-red-500",
    Checking: "bg-amber-400 animate-pulse",
  };
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium border border-line bg-surface rounded-full px-3 py-1.5">
      <span className={"size-2 rounded-full " + colors[state.status]} />
      <span className={state.status === "Server Connected" ? "text-emerald-500" : undefined}>
        {state.status}
      </span>
    </span>
  );
}
