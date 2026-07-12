import { randomUUID } from "node:crypto";
import type {
  CrmRecord,
  ImportSummary,
  JobStatus,
  MappingProfile,
  SkippedRecord,
} from "../schemas/crm.schema";
import type { SseChannel } from "../utils/sse";
import { logger } from "../utils/logger";

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

export interface Job {
  id: string;
  status: JobStatus;
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
  profile: MappingProfile | null;
  records: CrmRecord[];
  skipped: SkippedRecord[];
  processedRows: number;
  batchesDone: number;
  totalBatches: number;
  error: string | null;
  createdAt: number;
  subscribers: Set<SseChannel>;
}

/** Server-Sent Event payloads, discriminated by event name. */
export type JobEvent =
  | { event: "profile"; data: MappingProfile }
  | {
      event: "batch";
      data: { records: CrmRecord[]; skipped: SkippedRecord[] };
    }
  | { event: "progress"; data: ProgressPayload }
  | { event: "done"; data: { summary: ImportSummary } }
  | { event: "error"; data: { message: string } };

export interface ProgressPayload {
  processedRows: number;
  totalRows: number;
  batchesDone: number;
  totalBatches: number;
  imported: number;
  skipped: number;
}

const jobs = new Map<string, Job>();

export function createJob(input: {
  headers: string[];
  rows: Record<string, string>[];
}): Job {
  const job: Job = {
    id: randomUUID(),
    status: "queued",
    headers: input.headers,
    rows: input.rows,
    totalRows: input.rows.length,
    profile: null,
    records: [],
    skipped: [],
    processedRows: 0,
    batchesDone: 0,
    totalBatches: 0,
    error: null,
    createdAt: Date.now(),
    subscribers: new Set(),
  };
  jobs.set(job.id, job);
  return job;
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function progressOf(job: Job): ProgressPayload {
  return {
    processedRows: job.processedRows,
    totalRows: job.totalRows,
    batchesDone: job.batchesDone,
    totalBatches: job.totalBatches,
    imported: job.records.length,
    skipped: job.skipped.length,
  };
}

export function summaryOf(job: Job): ImportSummary {
  return {
    totalRows: job.totalRows,
    imported: job.records.length,
    skipped: job.skipped.length,
  };
}

/** Broadcast a typed event to every connected subscriber of a job. */
export function broadcast(job: Job, message: JobEvent): void {
  for (const channel of job.subscribers) {
    channel.send(message.event, message.data);
  }
}

export function addSubscriber(job: Job, channel: SseChannel): void {
  job.subscribers.add(channel);
}

export function removeSubscriber(job: Job, channel: SseChannel): void {
  job.subscribers.delete(channel);
}

/** Periodic TTL sweep — the store is intentionally stateless/ephemeral. */
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (now - job.createdAt > JOB_TTL_MS) {
      for (const channel of job.subscribers) channel.close();
      jobs.delete(id);
      logger.debug("Swept expired job", { jobId: id });
    }
  }
}, SWEEP_INTERVAL_MS);
// Do not keep the event loop alive solely for the sweeper.
sweeper.unref?.();
