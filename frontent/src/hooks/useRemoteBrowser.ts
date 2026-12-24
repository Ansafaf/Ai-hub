import { useCallback, useEffect, useRef, useState } from "react";

export type Phase = "idle" | "starting" | "connected" | "closed" | "error";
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

export function useRemoteBrowser() {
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
  useEffect(() => {
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      release.current?.();
    };
  }, [close]);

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
    let lastPing = 0;
    const deadline = window.setTimeout(
      () => fail("The remote browser took too long to start."),
      30000,
    );
    release.current = async (switching = false) => {
      release.current = null;
      abort.abort();
      clearTimeout(deadline);
      clearInterval(heartbeat);
      if (blob) URL.revokeObjectURL(blob);
      socket.current = null;
      if (session && (switching || ws?.readyState !== WebSocket.OPEN))
        await fetch(base + "/" + session.sessionId, {
          method: "DELETE",
          headers: { Authorization: "Bearer " + session.token },
          redirect: "error",
          keepalive: true,
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "close" }));
      ws?.close();
    };
    function fail(message: string) {
      if (abort.signal.aborted) return;
      void release.current?.();
      reset();
      record(message);
      setError(message);
      setPhase("error");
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
        if (details?.code === "proxy_site_unsupported")
          return fail("Singapore proxy mode is not available for this website. Switch to direct mode and retry.");
        if (details?.code === "proxy_config")
          return fail("Singapore proxy settings are missing or invalid on the browser server.");
        if (details?.code === "proxy_limited")
          return fail("IP verification is rate limited. Try again later.");
        if (details?.code === "proxy_verification")
          return fail("Could not verify a Singapore exit IP. The session was blocked.");
        return fail(
          response.status === 429
            ? "Session limit reached. Try again in a minute."
            : response.status === 503
              ? "The browser is busy or could not start. Try again shortly."
              : "The browser service refused this request.",
        );
      }
      session = (await response.json()) as Session;
      record("Session created; connecting browser stream");
      if (abort.signal.aborted) return;
      if (proxied && !session.proxy?.ip) return fail("No verified Singapore exit was returned.");
      if (proxied && session.proxy) setExit(session.proxy);
      setClientIp(session.clientIp);
      const url = new URL(base + "/" + session.sessionId + "/stream");
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const connection = new WebSocket(url, ["hub-v1", "auth." + session.token]);
      ws = connection;
      socket.current = connection;
      connection.onopen = () => {
        if (abort.signal.aborted) return;
        record("Browser stream connected");
        const ping = () => {
          if (connection.readyState !== WebSocket.OPEN) return;
          if (lastPing) return fail("The browser stopped responding.");
          lastPing = performance.now();
          connection.send(JSON.stringify({ type: "ping" }));
        };
        ping();
        heartbeat = window.setInterval(ping, 8000);
      };
      connection.onmessage = (event) => {
        if (abort.signal.aborted) return;
        if (event.data instanceof Blob) {
          clearTimeout(deadline);
          const previous = blob;
          blob = URL.createObjectURL(new Blob([event.data], { type: "image/jpeg" }));
          setFrame(blob);
          setPhase("connected");
          if (previous) URL.revokeObjectURL(previous);
          return;
        }
        const message = JSON.parse(event.data);
        if (message.type === "proxy" && proxied && message.exit?.ip) {
          setExit(message.exit);
          record(
            "Singapore verified by IPinfo · " +
              message.exit.ip +
              " · " +
              message.exit.elapsed +
              " ms",
          );
        }
        if (message.type === "state") setState(message);
        if (message.type === "pong") {
          setLatency(Math.round(performance.now() - lastPing));
          lastPing = 0;
        }
        if (message.type === "error") fail("The remote page stopped responding.");
      };
      connection.onerror = () => {
        record("Browser stream encountered a connection error");
      };
      connection.onclose = (event) => {
        const knownReasons = ["Session ended", "Session expired", "Session idle timeout", "Browser disconnected", "Browser page crashed", "Proxy verification failed", "Invalid or excessive controls"];
        const reason = knownReasons.includes(event.reason) ? event.reason : event.reason ? "Unrecognized reason" : "No reason provided";
        console.info("Browser stream closed", { code: event.code, reason });
        if (abort.signal.aborted) return;
        record(`Browser stream closed (code ${event.code}: ${reason})`);
        if (event.code === 4003) fail("Singapore verification was lost. Session closed.");
        else if (event.code === 1008) fail("The browser rejected an invalid or excessive control. Check the server log and try again.");
        else if (event.reason === "Session idle timeout") fail("The browser session ended after being idle. Try again.");
        else if (event.reason === "Session expired") fail("The browser session reached its time limit. Try again.");
        else fail("Browser connection lost. Check the connection log and try again.");
      };
    } catch {
      fail("Could not reach the browser service. Check its address and status.");
    }
  };
  function toggle() {
    if (phase === "starting") return;
    setEnabled(!enabled);
    if (phase === "connected") {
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
