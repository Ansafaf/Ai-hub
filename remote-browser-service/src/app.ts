import express, { type ErrorRequestHandler } from "express";
import { createServer } from "node:http";
import { settings } from "./config/settings.js";
import { routes, upgrade } from "./routes/browser.js";
import { Sessions } from "./services/sessions.js";
import { documents, policy } from "./services/demo.js";
import { publicAddress } from "./services/network.js";

export function application() {
  const sessions = new Sessions();
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  if (settings.trustProxy) app.set("trust proxy", 1);
  app.get("/", (_req, res) => {
    res.status(200).json({ success: true, message: "Remote Browser Service is running" });
  });
  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "healthy",
      service: "remote-browser",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });
  app.use("/api/browser", routes(sessions));
  for (const [path, document] of documents) {
    app.get(path, (req, res) => {
      const challenge = req.get("x-demo-challenge");
      if (challenge && /^[a-f0-9-]{36}$/.test(challenge)) res.set("X-Demo-Challenge", challenge);
      const peer = publicAddress(req.ip);
      if (peer) res.set("X-Demo-Peer", peer);
      res
        .set({ "Content-Security-Policy": policy, "Cache-Control": "no-store" })
        .type("html")
        .send(document);
    });
  }
  const error: ErrorRequestHandler = (_err, _req, res, _next) => {
    res.sendStatus(400);
  };
  app.use(error);
  const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, app);
  upgrade(server, sessions);
  return { server, sessions };
}
