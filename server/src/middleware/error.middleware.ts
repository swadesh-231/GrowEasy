import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { ApiError } from "../utils/api-error";
import { logger } from "../utils/logger";

/** 404 for unmatched routes — Express 5, no string wildcards. */
export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: { code: "JOB_NOT_FOUND", message: "Route not found." },
  });
}

/**
 * Central error middleware. Emits the uniform envelope `{ error: { code,
 * message } }` for every failure path, translating known error types.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return; // e.g. an SSE stream already flushed headers

  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }

  if (err instanceof MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: { code: "FILE_TOO_LARGE", message: "File exceeds the 5MB limit." },
      });
      return;
    }
    res.status(400).json({
      error: { code: "INVALID_FILE", message: err.message },
    });
    return;
  }

  logger.error("Unhandled error", {
    error: err instanceof Error ? err.stack ?? err.message : String(err),
  });
  res.status(500).json({
    error: { code: "INTERNAL", message: "An unexpected error occurred." },
  });
}
