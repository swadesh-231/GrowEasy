import type { Response } from "express";
import { logger } from "./logger";

const HEARTBEAT_MS = 15_000;

export interface SseChannel {
  send: (event: string, data: unknown) => void;
  close: () => void;
  readonly res: Response;
}

/**
 * Initialize an SSE response: correct headers (no buffering, no compression),
 * flush immediately, and keep the connection alive with a 15s comment
 * heartbeat. Returns a channel for emitting typed events.
 */
export function initSse(res: Response): SseChannel {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, HEARTBEAT_MS);

  const cleanup = () => clearInterval(heartbeat);
  res.on("close", cleanup);

  return {
    res,
    send(event, data) {
      try {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      } catch (err) {
        logger.warn("SSE write failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
    close() {
      cleanup();
      try {
        res.end();
      } catch {
        /* already closed */
      }
    },
  };
}
