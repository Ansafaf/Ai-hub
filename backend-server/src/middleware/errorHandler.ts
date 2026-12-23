import type { ErrorRequestHandler } from "express";
import { ServiceError } from "../services/integrations.js";
import { VerificationError } from "../types/server.types.js";

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) return next(error);
  if (error instanceof Error && "status" in error && (error.status === 400 || error.status === 413)) {
    return res.sendStatus(error.status);
  }
  const known = error instanceof VerificationError || error instanceof ServiceError;
  if (!known) console.error(error);
  if (known && error.retryAfterSeconds)
    res.set("Retry-After", String(error.retryAfterSeconds));
  res
    .status(known ? error.code : 500)
    .json({
      success: false,
      message: known ? error.message : "Internal server error",
      status: "unknown",
    });
};
