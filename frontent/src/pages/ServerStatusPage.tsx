import { RefreshCw } from "lucide-react";
import type { Server } from "../hooks/useServerStatus";
import { demo } from "../services/serverService";
import ServerIndicator from "../components/common/ServerIndicator";
export default function ServerStatusPage({ state, refresh }: Server) {
  const result = "info" in state ? state : null;
  const fields = [
    ["Backend connection", <ServerIndicator state={state} />],
    ["Public outgoing IP", result?.info.publicIp],
    ["Server country", result?.info.country],
    ["Server region", result?.info.region],
    [
      demo ? "Simulated latency" : "Response latency",
      result && result.latency + " ms",
    ],
    [
      demo ? "Demo loaded at" : "Last verification",
      result?.time.toLocaleString(),
    ],
  ];
  return (
    <main className="max-w-5xl mx-auto px-5 py-16">
      <div className="flex items-center justify-between flex-wrap gap-4 mb-8">
        <h1 className="text-4xl font-semibold tracking-tight">Server Status</h1>
        <button
          className="primary"
          onClick={refresh}
          disabled={state.status === "Checking"}
        >
          <RefreshCw />
          {state.status === "Unable to verify" ? "Retry" : "Refresh status"}
        </button>
      </div>
      {demo && (
        <p className="mb-5">
          <strong>Demo Data</strong> · These sample values do not verify a live
          connection.
        </p>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(([name, value]) => (
          <div className="panel" key={String(name)}>
            <dt className="text-muted text-sm">{name}</dt>
            <dd className="mt-4 text-lg break-words">{value ?? "—"}</dd>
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
