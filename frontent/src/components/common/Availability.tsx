import type { ServiceStatus } from "../../hooks/useResource";

const labels = {
  ready: "Configured",
  available: "Available",
  unavailable: "Unavailable",
  limited: "Rate limited",
  unconfigured: "Not configured",
  permission: "Permission required",
  demo: "Demo mode",
};

export default function Availability({ status }: { status?: ServiceStatus }) {
  const color =
    !status || status.state === "ready" || status.state === "demo"
      ? "text-muted"
      : status.state === "available"
        ? "text-emerald-400 [.light_&]:text-emerald-700"
        : "text-amber-400 [.light_&]:text-amber-800";
  return (
    <span className={"inline-flex items-center gap-2 text-xs " + color}>
      <span className="size-1.5 rounded-full bg-current" />
      {status ? labels[status.state] : "Status unknown"}
    </span>
  );
}
