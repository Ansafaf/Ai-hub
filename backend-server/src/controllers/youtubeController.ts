import type { RequestHandler } from "express";
import { getChannel, getVideo, searchVideos } from "../services/youtubeService.js";
import { ServiceError } from "../services/integrations.js";

export const search: RequestHandler = async (req, res) => {
  const { q = "", pageToken = "" } = req.query;
  if (typeof q !== "string" || typeof pageToken !== "string")
    throw new ServiceError(400, "Invalid YouTube parameters.");
  res.json(await searchVideos(q.trim(), pageToken));
};

export const video: RequestHandler<{ videoId: string }> = async (req, res) => {
  res.json(await getVideo(req.params.videoId));
};

export const channel: RequestHandler<{ channelId: string }> = async (req, res) => {
  res.json(await getChannel(req.params.channelId));
};
