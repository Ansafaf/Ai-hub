import type { RequestHandler } from "express";
import { settings } from "../config/settings.js";

export const access: RequestHandler = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "GET" && req.path === "/health" && !req.get("origin")) return next();
  if (req.get("origin") !== settings.appOrigin) {
    console.warn("Browser request rejected: origin does not match APP_ORIGIN");
    return res.sendStatus(403);
  }
  res.set({
    "Access-Control-Allow-Origin": settings.appOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    Vary: "Origin",
  });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
};

export function rateLimit(perPeer: number, total: number) {
  const hits: { time: number; peer: string }[] = [];
  return (peer: string) => {
    const now = Date.now();
    while (hits[0] && hits[0].time <= now - 60000) hits.shift();
    if (hits.length >= total || hits.filter((hit) => hit.peer === peer).length >= perPeer)
      return false;
    hits.push({ peer, time: now });
    return true;
  };
}
