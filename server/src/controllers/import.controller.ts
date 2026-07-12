import type { Request, Response } from "express";
import { parseCsvBuffer } from "../services/csv.service";
import {
  addSubscriber,
  createJob,
  getJob,
  progressOf,
  removeSubscriber,
  summaryOf,
} from "../services/job.service";
import { runPipeline } from "../services/pipeline.service";
import { ApiError } from "../utils/api-error";
import { initSse } from "../utils/sse";
import { logger } from "../utils/logger";

/** POST /api/import — accept a CSV, create a job, kick off the async pipeline. */
export function uploadHandler(req: Request, res: Response): void {
  if (!req.file) {
    throw new ApiError(400, "INVALID_FILE", "No file was uploaded.");
  }

  const { headers, rows } = parseCsvBuffer(req.file.buffer);
  const job = createJob({ headers, rows });

  // Fire-and-forget: the pipeline drives the job independently of this request.
  void runPipeline(job);

  logger.info("Import job created", {
    jobId: job.id,
    totalRows: job.totalRows,
    columns: headers.length,
  });

  res.status(202).json({
    jobId: job.id,
    totalRows: job.totalRows,
    headers,
  });
}

/** GET /api/import/:jobId/stream — SSE progress + incremental results. */
export function streamHandler(req: Request, res: Response): void {
  const job = getJob(req.params.jobId as string);
  if (!job) {
    throw new ApiError(404, "JOB_NOT_FOUND", "Import job not found or expired.");
  }

  const channel = initSse(res);

  // Snapshot on connect — makes a mid-job page refresh fully recoverable.
  channel.send("init", {
    status: job.status,
    progress: progressOf(job),
    profile: job.profile,
    records: job.records,
    skipped: job.skipped,
  });

  if (job.status === "done") {
    channel.send("done", { summary: summaryOf(job) });
    channel.close();
    return;
  }
  if (job.status === "error") {
    channel.send("error", { message: job.error ?? "Import failed." });
    channel.close();
    return;
  }

  addSubscriber(job, channel);
  // Client disconnect must NOT stop the job — only detach the subscriber.
  res.on("close", () => removeSubscriber(job, channel));
}

/** GET /api/import/:jobId/result — non-SSE fallback snapshot. */
export function resultHandler(req: Request, res: Response): void {
  const job = getJob(req.params.jobId as string);
  if (!job) {
    throw new ApiError(404, "JOB_NOT_FOUND", "Import job not found or expired.");
  }
  res.status(200).json({
    status: job.status,
    profile: job.profile,
    summary: summaryOf(job),
    records: job.records,
    skipped: job.skipped,
  });
}
