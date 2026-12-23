import { RefreshCw } from "lucide-react";
import type { Server } from "../hooks/useServerStatus";
import ServerIndicator from "../components/common/ServerIndicator";

function detail(value?: string) {
  return typeof value === "string" ? value.trim() || "N/A" : "N/A";
}

export default function ServerStatusPage({ state, refresh }: Server) {
  const { info, latency, time, locationError } = state;
  const fields = [
    ["Backend connection", <ServerIndicator state={state} />],
    ["Public outgoing IP", info?.publicIp],
    ["Network provider", detail(info?.isp)],
    ["Server country", info?.country],
    ["Server region", detail(info?.region)],
    ["Server city", detail(info?.city)],
    ["Server timezone", detail(info?.timezone)],
    ["Response latency", latency != null ? latency + " ms" : null],
    ["Last verification", time?.toLocaleString()],
  ];
  return (
    <main className="max-w-5xl mx-auto px-5 py-16">
      <div className="flex items-center justify-between flex-wrap gap-4 mb-8">
        <h1 className="text-4xl font-semibold tracking-tight">Server Status</h1>
        <button
          className="primary"
          onClick={refresh}
          disabled={state.checking}
        >
          <RefreshCw />
          {state.status === "Unable to verify" ? "Retry" : "Refresh status"}
        </button>
      </div>
      {locationError && (
        <p role="status" className="mb-5 text-muted">
          <strong>Location unavailable</strong> · {locationError}
        </p>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(([name, value]) => (
          <div className="panel" key={String(name)}>
            <dt className="text-muted text-sm">{name}</dt>
            <dd className="mt-4 text-lg break-words">{value ?? "N/A"}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 text-muted">
        This information represents the backend server's outgoing connection.
        Your device's public IP remains unchanged.
      </p>
    </main>
  );
}
