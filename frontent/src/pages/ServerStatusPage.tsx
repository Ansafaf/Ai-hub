import { RefreshCw } from "lucide-react";
import type { RemoteBrowser } from "../hooks/useRemoteBrowser";
import type { Server } from "../hooks/useServerStatus";
import Availability from "../components/common/Availability";
import { tools } from "../data/aiTools";
import { useServices } from "../hooks/useResource";
import ServerIndicator from "../components/common/ServerIndicator";
import { useOutletContext } from "react-router-dom";
import type { WebsiteStatuses } from "../hooks/useWebsiteStatus";

function detail(value?: string) {
  return typeof value === "string" ? value.trim() || "N/A" : "N/A";
}

export default function ServerStatusPage({
  state,
  refresh,
  browser,
}: Server & { browser: RemoteBrowser }) {
  const services = useServices();
  const { websites } = useOutletContext<{ websites: WebsiteStatuses }>();
  const { proxy, phase } = browser;
  const verified = phase === "connected" && proxy.enabled && proxy.exit;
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
          onClick={() => {
            refresh();
            services.retry();
          }}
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
      <p className="mt-6 text-muted leading-relaxed">
        The IP above belongs to the backend’s outgoing connection. Your device’s IP stays unchanged.
        The backend requests Claude replies, news and YouTube metadata. Your browser loads images
        and embedded video directly from the providers using your own connection.
      </p>
      <section className="panel mt-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-semibold">Singapore proxy · Remote browser</h2>
          <span className={verified ? "text-emerald-500" : "text-muted"}>
            {verified
              ? "Connected"
              : proxy.enabled && proxy.switching
                ? "Verifying…"
                : "Disconnected"}
          </span>
        </div>
        <p className="text-sm text-muted my-2 break-words">
          {verified
            ? `IPinfo verified ${verified.ip} at ${new Date(verified.checkedAt).toLocaleTimeString()} · ${verified.elapsed} ms`
            : "This indicator follows the remote browser session in this tab."}
        </p>
      </section>
      <h2 className="text-2xl font-semibold mt-10 mb-2">Service availability</h2>
      <p className="text-sm text-muted mb-5">
        Configured websites have an enabled route, but their availability has not been verified.
        For other services, refresh reads the last backend responses without sending a chat message
        or running a search. Playback depends on your browser and region.
      </p>
      {services.error && (
        <p role="alert" className="mb-4">
          {services.error}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools
          .filter((tool) => tool.kind === "website" || (tool.kind === "chat" && tool.path))
          .map((tool) => {
            const status = tool.kind === "website" ? undefined : services.data?.[tool.id];
            return (
              <div key={tool.id} className="panel">
                <h3 className="font-semibold mb-3">{tool.name}</h3>
                {services.loading && tool.kind !== "website" ? "Checking…" : <Availability status={status} website={tool.kind === "website"} disabled={!tool.path} websiteStatus={websites[tool.id]?.status} />}
                {tool.kind !== "website" && status?.route && (
                  <p className="text-sm text-muted mt-2">
                    {status.route === "direct"
                      ? "Direct server connection"
                      : status.route === "verified"
                        ? "Singapore proxy verified"
                        : "Singapore proxy unverified"}
                  </p>
                )}
                {status?.responseMs !== undefined && (
                  <p className="text-xs mt-2 text-muted">Last reply took {status.responseMs} ms</p>
                )}
                {status?.checkedAt && (
                  <p className="text-xs mt-2 text-muted">
                    Last response {new Date(status.checkedAt).toLocaleString()}
                  </p>
                )}
              </div>
            );
          })}
      </div>
    </main>
  );
}
