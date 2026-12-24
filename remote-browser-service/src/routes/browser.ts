import { Router, json } from "express";
import type { Server } from "node:http";
import { WebSocketServer } from "ws";
import { settings } from "../config/settings.js";
import { controllers } from "../controllers/browser.js";
import { access, rateLimit } from "../middleware/access.js";
import type { Sessions } from "../services/sessions.js";

export function routes(sessions: Sessions) {
  const router = Router();
  const { create, manage } = controllers(sessions);
  router.use(access);
  router.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  router.post("/sessions", json({ limit: "1kb", inflate: false }), create);
  router.route("/sessions/:sessionId").get(manage).delete(manage);
  return router;
}

export function upgrade(server: Server, sessions: Sessions) {
  const sockets = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 512,
  });
  const attempts = rateLimit(60, 300);
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    const id = /^\/api\/browser\/sessions\/([a-f0-9-]+)\/stream$/.exec(req.url ?? "")?.[1];
    // The browser cannot set an Authorization header. Authenticate at upgrade,
    // never in a URL, and negotiate only the first (non-secret) protocol.
    const token = /^hub-v1,\s*auth\.([\w-]{43})$/.exec(
      req.headers["sec-websocket-protocol"] ?? "",
    )?.[1];
    const session =
      id &&
      token &&
      req.headers.origin === settings.appOrigin &&
      attempts(req.socket.remoteAddress ?? "unknown") &&
      sessions.authorized(id, token);
    if (!session || session.socket) {
      console.warn("Browser stream upgrade rejected: origin, authentication, capacity or session state");
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => sessions.attach(session, ws));
  });
}
