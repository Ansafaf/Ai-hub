import { useCallback, useEffect, useRef, useState } from "react";

export type Phase = "idle" | "starting" | "connected" | "closed" | "error";
type RemoteState = {
  title: string;
  canBack: boolean;
  canForward: boolean;
  measurement: { ip: string | null; elapsed: number } | null;
};
type Session = {
  sessionId: string;
  token: string;
  clientIp: string | null;
};
export type Control =
  | { type: "click"; x: number; y: number }
  | { type: "key"; key: string }
  | { type: "scroll"; delta: number }
  | { type: "resize"; width: number; height: number }
  | { type: "back" | "forward" | "refresh" };

const origin =
  import.meta.env.VITE_BROWSER_URL || (import.meta.env.DEV ? "http://127.0.0.1:4100" : "");
const base = origin.replace(/\/+$/, "") + "/api/browser/sessions";

export function useRemoteBrowser() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [state, setState] = useState<RemoteState>();
  const [clientIp, setClientIp] = useState<string | null>(null);
  const [latency, setLatency] = useState<number>();
  const [frame, setFrame] = useState("");
  const release = useRef<(() => void) | null>(null);
  const socket = useRef<WebSocket | null>(null);

  const send = useCallback((control: Control) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(control));
  }, []);
  const close = useCallback(() => {
    release.current?.();
    setFrame("");
    setState(undefined);
    setClientIp(null);
    setLatency(undefined);
    setPhase("closed");
  }, []);
  useEffect(() => {
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      release.current?.();
    };
  }, [close]);

  const start = async () => {
    if (release.current) return;
    setPhase("starting");
    setError("");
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
    release.current = () => {
      release.current = null;
      abort.abort();
      clearTimeout(deadline);
      clearInterval(heartbeat);
      if (blob) URL.revokeObjectURL(blob);
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "close" }));
      ws?.close();
      socket.current = null;
      if (session && !ws)
        void fetch(base + "/" + session.sessionId, {
          method: "DELETE",
          headers: { Authorization: "Bearer " + session.token },
          redirect: "error",
          keepalive: true,
        }).catch(() => {});
    };
    function fail(message: string) {
      if (abort.signal.aborted) return;
      close();
      setError(message);
      setPhase("error");
    }
    try {
      if (!origin) return fail("This deployment has no browser service configured.");
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site: "demo" }),
        redirect: "error",
        signal: abort.signal,
      });
      if (!response.ok)
        return fail(
          response.status === 429
            ? "Session limit reached. Try again in a minute."
            : response.status === 503
              ? "The browser is busy or could not start. Try again shortly."
              : "The browser service refused this request.",
        );
      session = (await response.json()) as Session;
      if (abort.signal.aborted) return;
      setClientIp(session.clientIp);
      const url = new URL(base + "/" + session.sessionId + "/stream");
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const connection = new WebSocket(url, ["hub-v1", "auth." + session.token]);
      ws = connection;
      socket.current = connection;
      connection.onopen = () => {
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
        if (message.type === "state") setState(message);
        if (message.type === "pong") {
          setLatency(Math.round(performance.now() - lastPing));
          lastPing = 0;
        }
        if (message.type === "error") fail("The remote page stopped responding.");
      };
      connection.onerror = () => fail("Could not connect to the browser stream.");
      connection.onclose = (event) => {
        if (abort.signal.aborted) return;
        if (event.code === 1000) close();
        else fail("Browser connection lost. Start a new session.");
      };
    } catch {
      fail("Could not reach the browser service. Check its address and status.");
    }
  };
  return { phase, error, frame, clientIp, latency, state, start, close, send };
}
