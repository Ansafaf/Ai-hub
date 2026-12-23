import type { RequestHandler } from "express";
import { findArticle, latest } from "../services/newsService.js";

export const news: RequestHandler = async (_req, res) => {
  res.json({ items: await latest() });
};

export const article: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(await findArticle(req.params.id));
};
