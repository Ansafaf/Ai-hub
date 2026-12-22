import type { RequestHandler } from "express";
import { getServerInfo } from "../services/serverService.js";

export const health: RequestHandler = (_req, res) => {
  res
    .set("Cache-Control", "no-store")
    .json({
      success: true,
      message: "Backend is running",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
};
export const serverInfo: RequestHandler = async (_req, res) => {
  res.set("Cache-Control", "no-store").json(await getServerInfo());
};
