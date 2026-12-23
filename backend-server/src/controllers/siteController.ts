import type { RequestHandler } from "express";
import { siteDestination } from "../services/siteService.js";

export const redirectSite: RequestHandler<{ id: string }> = (req, res, next) => {
  const destination = siteDestination(req.params.id);
  if (!destination) return next();
  res.redirect(302, destination);
};
