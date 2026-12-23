import { isIP } from "node:net";
import type { RequestHandler } from "express";

const windowMs = 60_000;
const perClient = 12;
const perProcess = 60;

// A single bounded rolling window caps spending even if client identities rotate.
export function chatRateLimit(): RequestHandler {
  const requests: { client: string; time: number }[] = [];
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const now = Date.now();
    while (requests[0] && requests[0].time <= now - windowMs) requests.shift();
    const forwarded = process.env.RENDER === "true" && req.get("cf-connecting-ip");
    const client =
      forwarded && isIP(forwarded) ? forwarded : (req.socket.remoteAddress ?? "unknown");
    const own = requests.filter((entry) => entry.client === client);
    const oldest =
      own.length >= perClient ? own[0] : requests.length >= perProcess ? requests[0] : undefined;
    if (oldest) {
      res.set("Retry-After", String(Math.ceil((oldest.time + windowMs - now) / 1000)));
      res.status(429).json({ message: "Too many chat requests. Please try again later." });
      return;
    }
    requests.push({ client, time: now });
    next();
  };
}
