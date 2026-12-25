import type { ServiceStatus } from "../../hooks/useResource";

export default function Availability({ status, website = false, disabled = false }: {
  status?: ServiceStatus;
  website?: boolean;
  disabled?: boolean;
}) {
  if (!disabled && (!status || status.state === "demo" || (website && status.state === "ready")))
    return <span className="text-xs text-muted">Status unknown</span>;
  const label = disabled || (status && ["unavailable", "limited", "unconfigured", "permission"].includes(status.state))
    ? "Unavailable"
    : status?.state === "ready" && !website
      ? "Configured"
      : "Available";
  const color = label === "Configured"
    ? "text-blue-400 [.light_&]:text-blue-700"
    : label === "Available"
      ? "text-emerald-400 [.light_&]:text-emerald-700"
      : "text-red-400 [.light_&]:text-red-700";
  return (
    <span className={"inline-flex items-center gap-2 rounded-md bg-surface px-2.5 py-1 text-xs font-medium " + color}>
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
