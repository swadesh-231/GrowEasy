import express from "express";
import cors from "cors";
import { existsSync } from "node:fs";
import path from "node:path";
import { env } from "./config/env";
import { importRouter } from "./routes/import.routes";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";

export function createApp() {
  const app = express();

  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api", importRouter);

  // Single-service deploy: serve the built static client from the same origin,
  // so the browser talks to /api on the same host (no CORS, no second service).
  // Skipped in local dev where CLIENT_DIR doesn't exist and the client runs on :3000.
  const clientDir = path.resolve(env.CLIENT_DIR);
  if (existsSync(clientDir)) {
    app.use(express.static(clientDir));
    // SPA fallback: any non-API GET that didn't match a file returns index.html.
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) return next();
      res.sendFile(path.join(clientDir, "index.html"));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
