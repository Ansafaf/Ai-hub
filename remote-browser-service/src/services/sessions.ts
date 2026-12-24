import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { WebSocket } from "ws";
import { settings } from "../config/settings.js";
import { launchBrowser, type Remote } from "./browser.js";
import { parseCommand } from "../types/protocol.js";

interface Session {
  site: "demo" | "middle-east-eye";
  id: string;
  token: string;
  remote: Remote;
  expires: number;
  lastInput: number;
  socket?: WebSocket;
  timer?: NodeJS.Timeout;
}

export class Sessions {
  private sessions = new Map<string, Session>();
  private active = 0;
  private stopped = false;

  async create(singapore = false, site: "demo" | "middle-east-eye" = "demo") {
    if (this.stopped || this.active >= settings.maxSessions) return null;
    this.active++;
    try {
      const remote = await launchBrowser(singapore, site);
      if (this.stopped) {
        await remote.browser.close();
        this.active--;
        return null;
      }
      const session: Session = {
        site,
        id: randomUUID(),
        token: randomBytes(32).toString("base64url"),
        remote,
        expires: Date.now() + settings.lifetimeMs,
        lastInput: Date.now(),
      };
      this.sessions.set(session.id, session);
      console.info("Browser session created");
      remote.browser.on("disconnected", () => void this.end(session, "Browser disconnected"));
      remote.page.on("crash", () => void this.end(session, "Browser page crashed"));
      remote.page.on("close", () => void this.end(session, "Browser disconnected"));
      session.timer = setInterval(() => {
        const now = Date.now();
        const idle = session.socket ? settings.idleMs : Math.min(settings.idleMs, 15000);
        if (now >= session.expires) void this.end(session, "Session expired");
        else if (now - session.lastInput >= idle) void this.end(session, "Session idle timeout");
      }, 500);
      return session;
    } catch (error) {
      this.active--;
      throw error;
    }
  }

  authorized(id: string, token: string) {
    const session = this.sessions.get(id);
    if (
      !session ||
      Date.now() >= session.expires ||
      !/^[\w-]{43}$/.test(token) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(session.token))
    )
      return;
    return session;
  }

  async end(session: Session, reason = "Session ended") {
    if (!this.sessions.delete(session.id)) return;
    console.info("Browser session ended:", reason);
    clearInterval(session.timer);
    session.socket?.close(1000, reason);
    try {
      await session.remote.browser.close();
    } finally {
      this.active--;
    }
  }

  async shutdown() {
    this.stopped = true;
    await Promise.all([...this.sessions.values()].map((s) => this.end(s, "Service shutting down")));
  }

  attach(session: Session, socket: WebSocket) {
    session.socket = socket;
    const { remote } = session;
    let stopped = false;
    let timer: NodeJS.Timeout;
    let verification: NodeJS.Timeout | undefined;
    const stop = (reason: string) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      clearTimeout(verification);
      void this.end(session, reason);
    };
    console.info("Browser stream connected");
    socket.on("close", (code, reason) => {
      const text = reason.toString();
      const known = [
        "Invalid or excessive controls", "Proxy verification failed", "Session expired",
        "Session idle timeout", "Browser disconnected", "Browser page crashed",
        "Service shutting down", "Client requested deletion", "Client requested close",
        "WebSocket closed", "WebSocket transport error", "Browser control failed",
        "Browser page closed during capture", "Control queue limit exceeded",
        "Invalid control message", "Binary message rejected", "Message rate limit exceeded",
      ];
      console.info("Browser stream closed:", { code, reason: known.includes(text) ? text : text ? "Other reason" : "No reason provided" });
      stop("WebSocket closed");
    });
    socket.on("error", () => {
      console.warn("Browser stream transport error");
      stop("WebSocket transport error");
    });
    const send = (value: unknown) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
    };
    function reportExit() {
      if (stopped || !remote.exit) return;
      send({ type: "proxy", exit: remote.exit });
      verification = setTimeout(() => {
        void remote.recheck().then(reportExit, () => {
          if (stopped) return;
          socket.close(4003, "Proxy verification failed");
          stop("Proxy verification failed");
        });
      }, 60000);
    }
    reportExit();
    // One encoder per session. Drop redundant frames and wait for slow clients.
    let previous: Buffer | undefined;
    let previousState = "";
    let dirtyUntil = Date.now() + 1000;
    let pending = Promise.resolve();
    const capture = async () => {
      if (stopped || socket.readyState !== WebSocket.OPEN) return;
      if (socket.bufferedAmount < 256_000 && (remote.continuous || Date.now() <= dirtyUntil)) {
        try {
          const state = JSON.stringify(await remote.state());
          const frame = await remote.page.screenshot({ type: "jpeg", quality: 72, timeout: 4000 });
          if (socket.readyState !== WebSocket.OPEN) return;
          if (previousState !== state) {
            socket.send(state);
            previousState = state;
          }
          if (!previous?.equals(frame)) {
            socket.send(frame);
            previous = frame;
          }
        } catch {
          if (remote.page.isClosed()) return stop("Browser page closed during capture");
          // A navigation may replace the document during capture. Retry the next frame.
        }
      }
      if (!stopped)
        timer = setTimeout(() => {
          pending = pending.then(capture);
        }, remote.continuous ? 500 : 140);
    };
    pending = capture();
    let queued = 0;
    let windowStart = Date.now();
    let count = 0;
    socket.on("message", (data, binary) => {
      if (stopped) return;
      if (Date.now() >= session.expires) return stop("Session expired");
      if (Date.now() - session.lastInput >= settings.idleMs) return stop("Session idle timeout");
      if (Date.now() - windowStart >= 1000) {
        windowStart = Date.now();
        count = 0;
      }
      const cmd = binary ? null : parseCommand(data.toString());
      if (!cmd || ++count > 80) {
        const reason = !cmd ? (binary ? "Binary message rejected" : "Invalid control message") : "Message rate limit exceeded";
        console.warn("Browser stream policy violation:", reason);
        socket.close(1008, "Invalid or excessive controls");
        stop(reason);
        return;
      }
      if (cmd.type === "close") return stop("Client requested close");
      if (cmd.type === "ping") {
        send({ type: "pong" });
        return;
      }
      if (queued >= 32) {
        console.warn("Browser stream policy violation: Control queue limit exceeded", { queued });
        socket.close(1008, "Invalid or excessive controls");
        stop("Control queue limit exceeded");
        return;
      }
      session.lastInput = Date.now();
      queued++;
      pending = pending
        .then(async () => {
          if (!stopped) await remote.input(cmd);
          dirtyUntil = Date.now() + 850;
        })
        .catch(() => {
          send({ type: "error" });
          stop("Browser control failed");
        })
        .finally(() => {
          queued--;
        });
    });
  }
}
