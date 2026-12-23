import type { RequestHandler } from "express";
import { sites } from "../config/settings.js";
import { rateLimit } from "../middleware/access.js";
import { publicAddress } from "../services/network.js";
import type { Sessions } from "../services/sessions.js";

export function controllers(sessions: Sessions) {
  const starts = rateLimit(8, 30);
  const reads = rateLimit(120, 500);
  const create: RequestHandler = async (req, res) => {
    if (!starts(req.ip ?? "unknown")) return res.set("Retry-After", "60").sendStatus(429);
    if (
      !req.body ||
      req.body.site !== "demo" ||
      !sites.demo.enabled ||
      Object.keys(req.body).length !== 1 ||
      Object.keys(req.query).length
    )
      return res.sendStatus(400);
    try {
      const session = await sessions.create();
      if (!session)
        return res.status(503).json({ message: "All browser slots are busy. Try again shortly." });
      if (res.destroyed) return void sessions.end(session);
      res
        .status(201)
        .json({
          sessionId: session.id,
          token: session.token,
          expiresAt: session.expires,
          clientIp: publicAddress(req.ip),
        });
    } catch {
      res
        .status(503)
        .json({ message: "Sandboxed Chromium or the approved test site could not start." });
    }
  };
  const manage: RequestHandler<{ sessionId: string }> = async (req, res) => {
    if (!reads(req.ip ?? "unknown")) return res.set("Retry-After", "60").sendStatus(429);
    const token = /^Bearer ([\w-]+)$/.exec(req.get("authorization") ?? "")?.[1] ?? "";
    const session = sessions.authorized(req.params.sessionId, token);
    if (!session) return res.sendStatus(404);
    if (req.method === "DELETE") {
      await sessions.end(session);
      return res.sendStatus(204);
    }
    res.json({
      sessionId: session.id,
      site: "demo",
      connected: Boolean(session.socket),
      expiresAt: session.expires,
    });
  };
  return { create, manage };
}
