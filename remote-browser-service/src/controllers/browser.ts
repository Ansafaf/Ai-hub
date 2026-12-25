import type { RequestHandler } from "express";
import { rateLimit } from "../middleware/access.js";
import { publicAddress } from "../services/network.js";
import type { Sessions } from "../services/sessions.js";
import { ProxyFailure } from "../services/singapore.js";

export function controllers(sessions: Sessions) {
  const starts = rateLimit(8, 30);
  const reads = rateLimit(120, 500);
  const create: RequestHandler = async (req, res) => {
    if (!starts(req.ip ?? "unknown")) return res.set("Retry-After", "60").sendStatus(429);
    if (
      !req.body ||
      !["demo", "middle-east-eye"].includes(req.body.site) ||
      (req.body.proxy !== undefined && req.body.proxy !== "singapore") ||
      Object.keys(req.body).some((key) => key !== "site" && key !== "proxy") ||
      Object.keys(req.query).length
    )
      return res.sendStatus(400);
    if (req.body.site === "middle-east-eye" && req.body.proxy === "singapore")
      return res.status(400).json({ code: "proxy_site_unsupported" });
    try {
      console.info("Browser session launch requested");
      const session = await sessions.create(req.body.proxy === "singapore", req.body.site);
      if (!session) {
        console.warn("Browser session launch refused: capacity reached or service stopping");
        return res.status(503).json({ message: "All browser slots are busy. Try again shortly." });
      }
      if (res.destroyed) return void sessions.end(session, "Session creation response disconnected");
      res
        .status(201)
        .json({
          sessionId: session.id,
          token: session.token,
          expiresAt: session.expires,
          proxy: session.remote.exit,
          clientIp: publicAddress(req.ip),
        });
    } catch (error) {
      if (error instanceof ProxyFailure) {
        console.warn("Browser session launch failed:", error.code);
        return res.status(error.code === "proxy_limited" ? 429 : 503).json({ code: error.code });
      }
      if (req.body.site !== "demo" && typeof error === "object" && error !== null && "code" in error && ["ENOTFOUND", "EAI_AGAIN"].includes(String(error.code))) {
        return res.status(503).json({ message: "Website could not be reached.", websiteStatus: { type: "website-status", websiteId: req.body.site, status: "unavailable", timestamp: Date.now() } });
      }
      const message = error instanceof Error ? error.message : "";
      const category = /executable doesn't exist/i.test(message)
        ? "Chromium executable missing"
        : /sandbox|user namespace/i.test(message)
          ? "Chromium sandbox unavailable"
          : "Chromium or test page failed to start";
      console.error("Browser session launch failed:", category, "service RSS MB:", Math.round(process.memoryUsage().rss / 1024 / 1024));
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
      await sessions.end(session, "Client requested deletion");
      return res.sendStatus(204);
    }
    res.json({
      sessionId: session.id,
      site: session.site,
      connected: Boolean(session.socket),
      proxy: session.remote.exit,
      expiresAt: session.expires,
    });
  };
  return { create, manage };
}
