import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Monitor } from "lucide-react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import type { RemoteBrowser } from "../hooks/useRemoteBrowser";
import BrowserToolbar from "../components/browser/BrowserToolbar";
import BrowserViewport from "../components/browser/BrowserViewport";
import ConnectionIndicator from "../components/browser/ConnectionIndicator";
import BrowserLoadingScreen from "../components/browser/BrowserLoadingScreen";

export default function RemoteBrowserPage() {
  const { browser } = useOutletContext<{ browser: RemoteBrowser }>();
  const { phase, frame, start, close, send, clientIp, latency, state, error, proxy, events } =
    browser;
  const site = useLocation().pathname.endsWith("/middle-east-eye") ? "middle-east-eye" : "demo";
  const startRef = useRef(start);
  useEffect(() => { startRef.current = start; }, [start]);
  useEffect(() => {
    if (site === "middle-east-eye" && browser.site === site && phase !== "idle") return;
    if (site === "demo" && (browser.site === site || (phase !== "starting" && phase !== "connected" && phase !== "reconnecting"))) return;
    const timer = window.setTimeout(() => startRef.current(site), 0);
    return () => window.clearTimeout(timer);
  }, [site, browser.site, phase]);
  const host = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const connected = phase === "connected" || phase === "reconnecting";
  const [backVisible, setBackVisible] = useState(true);
  const hideTimer = useRef<number | undefined>(undefined);
  const showBack = () => {
    setBackVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setBackVisible(false), 3000);
  };
  useEffect(() => {
    if (site !== "middle-east-eye") return;
    const timer = window.setTimeout(() => setBackVisible(false), 3000);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(hideTimer.current);
    };
  }, [site]);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === host.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  useEffect(() => {
    if (!connected && host.current && document.fullscreenElement === host.current)
      void document.exitFullscreen().catch(() => {});
  }, [connected]);
  const metrics = [
    ["Client public IP", clientIp],
    ["Chromium outgoing IP", proxy.exit?.ip ?? state?.measurement?.ip],
    ["Browser connection RTT", latency === undefined ? null : latency + " ms"],
    [
      "Test page request",
      state?.measurement ? state.measurement.elapsed + " ms" : "Bundled locally",
    ],
  ];
  if (site === "middle-east-eye") {
    return (
      <main className="fixed inset-0 z-50 w-screen h-dvh overflow-hidden bg-black flex flex-col" onPointerMove={showBack} onPointerDown={showBack}>
        {connected ? (
          <BrowserViewport frame={frame} send={send} touchScroll active={phase === "connected"} />
        ) : (
          <BrowserLoadingScreen phase={phase} error={error} site={site} start={() => start(site)} close={close} />
        )}
        {phase === "reconnecting" && (
          <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 z-10 rounded-full bg-black/80 px-4 py-2 text-sm text-white shadow-lg">
            Reconnecting…
          </div>
        )}
        <Link
          to="/"
          aria-label="Back to AI Hub"
          onFocus={showBack}
          className={"absolute top-3 left-3 z-10 grid place-items-center w-10 h-10 rounded-full bg-black/70 text-white shadow-lg transition-opacity focus:opacity-100 hover:opacity-100 " + (backVisible ? "opacity-80" : "opacity-0")}
        >
          <ArrowLeft size={19} />
        </Link>
      </main>
    );
  }
  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex flex-wrap gap-3 items-center justify-between mb-5">
        <h1 className="flex gap-3 items-center text-2xl sm:text-3xl font-semibold tracking-tight">
          <Monitor /> Remote browser
        </h1>
        <ConnectionIndicator phase={phase} />
      </div>
      <p className="mb-4 text-sm text-muted">
        {proxy.enabled
          ? connected && proxy.exit
            ? "Singapore proxy connected · IPinfo verified"
            : "Singapore proxy selected · Verification required"
          : "Direct connection selected"}{" "}
        · Change in Settings
      </p>
      <div
        ref={host}
        className={
          "border border-line rounded-2xl overflow-hidden bg-side flex flex-col " +
          (connected ? "h-[65dvh] min-h-[370px] " : "") +
          (fullscreen && connected ? "fixed inset-0 z-50 h-dvh! rounded-none!" : "")
        }
      >
        {connected ? (
          <>
            <BrowserToolbar
              canBack={!!state?.canBack}
              canForward={!!state?.canForward}
              title={state?.title ?? "Test site"}
              search={false}
              send={send}
              close={close}
              fullscreen={fullscreen}
              toggle={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else if (fullscreen) setFullscreen(false);
                else if (document.fullscreenEnabled)
                  void host.current?.requestFullscreen().catch(() => setFullscreen(true));
                else setFullscreen(!fullscreen);
              }}
            />
            <BrowserViewport frame={frame} send={send} active={phase === "connected"} />
          </>
        ) : (
          <BrowserLoadingScreen phase={phase} error={error} site={site} start={() => start(site)} close={close} />
        )}
      </div>
      {connected && (
        <>
          <p className="mt-4 text-sm text-muted">
            {site === "demo"
              ? "Click inside the viewport to type. Press Escape to release focus. Use sample text only."
              : "Use the toolbar to search Middle East Eye. External links and media are blocked."}
          </p>
          <dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 my-5">
            {metrics.map(([name, value]) => (
              <div className="panel" key={name}>
                <dt className="text-muted text-xs">{name}</dt>
                <dd className="mt-2 font-medium break-all">{value ?? "Unavailable"}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted">
            {state?.measurement
              ? "The controlled endpoint confirmed a request from remote Chromium. Client and browser IPs may match on a shared network."
              : "The demo pages are bundled locally. Only an enabled proxy makes an external IP check."}
          </p>
        </>
      )}
      {events.length > 0 && (
        <section className="mt-6 panel">
          <h2 className="font-semibold">Connection log</h2>
          <ol role="log" className="mt-3 text-sm text-muted space-y-1 break-words">
            {events.map((entry, index) => (
              <li key={index}>{entry}</li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}
