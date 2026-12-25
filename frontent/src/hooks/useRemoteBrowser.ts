import { useCallback, useEffect, useRef, useState } from "react";

export type Phase = "idle" | "starting" | "connected" | "reconnecting" | "closed" | "error";
export type BrowserSite = "demo" | "middle-east-eye";
type RemoteState = {
  title: string;
  canBack: boolean;
  canForward: boolean;
  measurement: { ip: string | null; elapsed: number } | null;
};
type Exit = { ip: string; elapsed: number; checkedAt: number };
type Session = {
  sessionId: string;
  token: string;
  clientIp: string | null;
  proxy?: Exit | null;
};
export type Control =
  | { type: "click"; x: number; y: number }
  | { type: "key"; key: string }
  | { type: "scroll"; delta: number }
  | { type: "resize"; width: number; height: number }
  | { type: "search"; query: string }
  | { type: "back" | "forward" | "refresh" };

const origin =
  import.meta.env.VITE_BROWSER_URL || (import.meta.env.DEV ? "http://127.0.0.1:4100" : "");
const base = origin.replace(/\/+$/, "") + "/api/browser/sessions";

export function useRemoteBrowser(onWebsiteStatus: (websiteId: string, status: "available" | "unavailable") => void) {
  const [enabled, setEnabled] = useState(false);
  const [exit, setExit] = useState<Exit | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const record = useCallback((text: string) => {
    const event = new Date().toLocaleTimeString() + " · " + text;
    setEvents((prev) => [...prev.slice(-7), event]);
  }, []);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [state, setState] = useState<RemoteState>();
  const [clientIp, setClientIp] = useState<string | null>(null);
  const [latency, setLatency] = useState<number>();
  const [frame, setFrame] = useState("");
  const release = useRef<((switching?: boolean) => Promise<void>) | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const selectedSite = useRef<BrowserSite>("demo");

  const send = useCallback((control: Control) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(control));
  }, []);
  const reset = useCallback(() => {
    setExit(null);
    setFrame("");
    setState(undefined);
    setClientIp(null);
    setLatency(undefined);
    setPhase("closed");
  }, []);
  const close = useCallback(() => {
    void release.current?.();
    reset();
    record("Session closed");
  }, [record, reset]);
  useEffect(() => () => { void release.current?.(); }, []);

  const launch = async (proxied: boolean, previous?: Promise<void>) => {
    if (release.current) return;
    setPhase("starting");
    setError("");
    record(proxied ? "Requesting Singapore verification" : "Starting a direct session");
    const abort = new AbortController();
    let session: Session | undefined;
    let ws: WebSocket | undefined;
    let blob = "";
    let heartbeat: number | undefined;
    let retry: number | undefined;
    let connectionDeadline: number | undefined;
    let disconnectedAt = 0;
    let attempt = 0;
    let lastPing = 0;
    let hasFrame = false;
    const site = selectedSite.current;
    let lastWebsiteTimestamp = 0;
    const receiveWebsiteStatus = (value: unknown) => {
      if (abort.signal.aborted || !value || typeof value !== "object") return;
      const event = value as Record<string, unknown>;
      if (event.type !== "website-status" || event.websiteId !== site || site === "demo" ||
          (event.status !== "available" && event.status !== "unavailable") ||
          typeof event.timestamp !== "number" || !Number.isFinite(event.timestamp) || event.timestamp <= lastWebsiteTimestamp) return;
      lastWebsiteTimestamp = event.timestamp;
      onWebsiteStatus(site, event.status);
    };
    const deadline = window.setTimeout(() => fail("The remote browser took too long to start."), 30000);
    const clearConnectionTimers = () => {
      window.clearInterval(heartbeat);
      window.clearTimeout(connectionDeadline);
      heartbeat = undefined;
      connectionDeadline = undefined;
      lastPing = 0;
    };
    const ping = () => {
      if (!ws || ws.readyState !== WebSocket.OPEN || document.hidden) return;
      if (lastPing && performance.now() - lastPing >= 40000) {
        lost(ws);
        return;
      }
      if (!lastPing) {
        lastPing = performance.now();
        ws.send(JSON.stringify({ type: "ping" }));
      }
    };
    const wake = () => {
      if (document.hidden || abort.signal.aborted) return;
      if (ws?.readyState === WebSocket.OPEN) {
        lastPing = 0;
        ping();
      } else if (ws && ws.readyState === WebSocket.CLOSING) {
        lost(ws);
      } else if (session && (!ws || ws.readyState === WebSocket.CLOSED)) {
        window.clearTimeout(retry);
        connect();
      }
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    release.current = async (switching = false) => {
      release.current = null;
      abort.abort();
      clearTimeout(deadline);
      clearTimeout(retry);
      clearConnectionTimers();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
      if (blob) URL.revokeObjectURL(blob);
      socket.current = null;
      if (!switching && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "close" }));
      if (!switching) ws?.close();
      if (session) {
        const deletion = fetch(base + "/" + session.sessionId, {
          method: "DELETE",
          headers: { Authorization: "Bearer " + session.token },
          redirect: "error",
          keepalive: true,
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
        if (switching) await deletion;
      }
      if (switching) ws?.close();
    };
    function fail(message: string) {
      if (abort.signal.aborted) return;
      void release.current?.();
      reset();
      record(message);
      setError(message);
      setPhase("error");
    }
    function lost(connection: WebSocket) {
      if (abort.signal.aborted || ws !== connection) return;
      clearTimeout(deadline);
      clearConnectionTimers();
      ws = undefined;
      socket.current = null;
      if (connection.readyState === WebSocket.OPEN || connection.readyState === WebSocket.CONNECTING)
        connection.close();
      if (!disconnectedAt) disconnectedAt = Date.now();
      setPhase("reconnecting");
      record("Connection lost; reconnecting");
      retry = window.setTimeout(connect, Math.min(5000, 1000 * 2 ** Math.min(attempt++, 3)));
    }
    function connect() {
      if (!session || abort.signal.aborted) return;
      if (disconnectedAt && Date.now() - disconnectedAt >= 120000) {
        fail("The browser connection could not be restored. Please start a new session.");
        return;
      }
      const url = new URL(base + "/" + session.sessionId + "/stream");
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const connection = new WebSocket(url, ["hub-v1", "auth." + session.token]);
      ws = connection;
      socket.current = connection;
      connectionDeadline = window.setTimeout(() => lost(connection), 10000);
      connection.onopen = () => {
        if (abort.signal.aborted || ws !== connection) return;
        clearTimeout(connectionDeadline);
        disconnectedAt = 0;
        attempt = 0;
        record("Browser stream connected");
        if (hasFrame) setPhase("connected");
        ping();
        heartbeat = window.setInterval(ping, 20000);
      };
      connection.onmessage = (event) => {
        if (abort.signal.aborted || ws !== connection) return;
        if (event.data instanceof Blob) {
          clearTimeout(deadline);
          hasFrame = true;
          const previousBlob = blob;
          blob = URL.createObjectURL(new Blob([event.data], { type: "image/jpeg" }));
          setFrame(blob);
          setPhase("connected");
          if (previousBlob) URL.revokeObjectURL(previousBlob);
          return;
        }
        const message = JSON.parse(event.data);
        if (message.type === "website-status") receiveWebsiteStatus(message);
        if (message.type === "proxy" && proxied && message.exit?.ip) {
          setExit(message.exit);
          record("Singapore verified by IPinfo · " + message.exit.ip + " · " + message.exit.elapsed + " ms");
        }
        if (message.type === "state") setState(message);
        if (message.type === "pong" && lastPing) {
          setLatency(Math.round(performance.now() - lastPing));
          lastPing = 0;
        }
        if (message.type === "error") fail("The remote page stopped responding.");
      };
      connection.onerror = () => record("Browser stream encountered a connection error");
      connection.onclose = (event) => {
        if (abort.signal.aborted || ws !== connection) return;
        if (event.code === 4003) return fail("Singapore verification was lost. Session closed.");
        if (event.code === 1008) return fail("The browser rejected an invalid or excessive control.");
        if (["Browser disconnected", "Browser page crashed", "Session expired", "Service shutting down"].includes(event.reason))
          return fail("The remote browser session ended. Please start a new session.");
        lost(connection);
      };
    }
    try {
      if (previous) await previous;
      if (abort.signal.aborted) return;
      if (!origin) return fail("This deployment has no browser service configured.");
      record("Requesting a browser session");
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(proxied ? { site: selectedSite.current, proxy: "singapore" } : { site: selectedSite.current }),
        redirect: "error",
        signal: abort.signal,
      });
      if (!response.ok) {
        record(`Session request failed (HTTP ${response.status})`);
        const details = await response.json().catch(() => null);
        receiveWebsiteStatus(details?.websiteStatus);
        if (details?.code === "proxy_site_unsupported") return fail("Singapore proxy mode is not available for this website. Switch to direct mode and retry.");
        if (details?.code === "proxy_config") return fail("Singapore proxy settings are missing or invalid on the browser server.");
        if (details?.code === "proxy_limited") return fail("IP verification is rate limited. Try again later.");
        if (details?.code === "proxy_verification") return fail("Could not verify a Singapore exit IP. The session was blocked.");
        return fail(response.status === 429 ? "Session limit reached. Try again in a minute." : response.status === 503 ? "The browser is busy or could not start. Try again shortly." : "The browser service refused this request.");
      }
      session = (await response.json()) as Session;
      if (abort.signal.aborted) return;
      if (proxied && !session.proxy?.ip) return fail("No verified Singapore exit was returned.");
      if (proxied && session.proxy) setExit(session.proxy);
      setClientIp(session.clientIp);
      record("Session created; connecting browser stream");
      connect();
    } catch {
      fail("Could not reach the browser service. Check its address and status.");
    }
  };

  function toggle() {
    if (phase === "starting") return;
    setEnabled(!enabled);
    if (phase === "connected" || phase === "reconnecting") {
      // A Playwright proxy belongs to a browser process. Release the old slot
      // before requesting a fresh isolated process, even on one-slot hosts.
      const previous = release.current?.(true);
      reset();
      record("Restarting the browser to change route");
      void launch(!enabled, previous);
    } else if (phase === "error") {
      reset();
      setError("");
    }
  }
  const proxy = { enabled, toggle, exit, switching: phase === "starting" };
  return {
    phase,
    site: selectedSite.current,
    error,
    frame,
    clientIp,
    latency,
    state,
    start: (site: BrowserSite = "demo") => {
      if (release.current && selectedSite.current === site) return;
      const previous = release.current?.(true);
      if (previous) reset();
      selectedSite.current = site;
      void launch(enabled, previous);
    },
    close,
    send,
    proxy,
    events,
  };
}

export type RemoteBrowser = ReturnType<typeof useRemoteBrowser>;
