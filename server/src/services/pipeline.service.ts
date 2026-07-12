import { env } from "../config/env";
import {
  CRM_STATUS,
  type CrmRecord,
  type CrmStatus,
  type MappingProfile,
  type MappingProfileWire,
  type SkippedRecord,
} from "../schemas/crm.schema";
import {
  extractBatch,
  profileCsv,
  type BatchRow,
} from "./ai.service";
import {
  broadcast,
  progressOf,
  summaryOf,
  type Job,
} from "./job.service";
import { normalizeRecord, reconcileIndices } from "./normalize.service";
import { chunk, computeBatchSize, promisePool } from "../utils/batch";
import { withRetry } from "../utils/retry";
import { truncateCell } from "../utils/text";
import { logger } from "../utils/logger";

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const SAMPLE_HEAD = 10;
const SAMPLE_TAIL = 5;
const SAMPLE_CELL_MAX = 300;
const PAYLOAD_CELL_MAX = 500;

const STATUS_SET = new Set<string>(CRM_STATUS);

/** Coerce a loosely-typed wire profile into a clean, enum-safe MappingProfile. */
function sanitizeProfile(wire: MappingProfileWire): MappingProfile {
  return {
    ...wire,
    status_vocabulary: wire.status_vocabulary.map((v) => ({
      value: v.value,
      maps_to:
        v.maps_to && STATUS_SET.has(v.maps_to) ? (v.maps_to as CrmStatus) : null,
    })),
  };
}

/** True if any cell in the row carries a contact signal (email or ≥7 digits). */
function hasContactSignal(values: string[]): boolean {
  let hasEmail = false;
  let hasPhone = false;
  for (const v of values) {
    if (!hasEmail && EMAIL_RE.test(v)) hasEmail = true;
    if (!hasPhone && v.replace(/\D/g, "").length >= 7) hasPhone = true;
    if (hasEmail || hasPhone) return true;
  }
  return false;
}

/** Build a compact, truncated data object for the AI from active columns only. */
function buildRowData(
  row: Record<string, string>,
  activeHeaders: string[],
  cellMax: number,
): Record<string, string> {
  const data: Record<string, string> = {};
  for (const h of activeHeaders) {
    const value = row[h] ?? "";
    if (value !== "") data[h] = truncateCell(value, cellMax);
  }
  return data;
}

/**
 * Run the full import pipeline for a job (§4.2). Designed to degrade
 * gracefully: profiling failure → null profile; a dead batch → its rows are
 * skipped, never lost. The invariant `imported + skipped === totalRows` is
 * enforced at the end.
 */
export async function runPipeline(job: Job): Promise<void> {
  try {
    // ── 1. Drop all-empty columns (no signal, wasted tokens) ────────────────
    const droppedEmptyColumns = job.headers.filter((h) =>
      job.rows.every((r) => (r[h] ?? "").trim() === ""),
    );
    const activeHeaders = job.headers.filter(
      (h) => !droppedEmptyColumns.includes(h),
    );

    // ── 2. Pre-filter rows (no AI) ──────────────────────────────────────────
    const candidates: BatchRow[] = [];
    for (let i = 0; i < job.rows.length; i++) {
      const row = job.rows[i]!;
      const values = activeHeaders.map((h) => (row[h] ?? "").trim());
      const allEmpty = values.every((v) => v === "");
      if (allEmpty) {
        job.skipped.push({ row_index: i, reason: "empty row", raw: row });
        continue;
      }
      if (!hasContactSignal(values)) {
        job.skipped.push({
          row_index: i,
          reason: "no email or mobile number",
          raw: row,
        });
        continue;
      }
      candidates.push({
        row_index: i,
        data: buildRowData(row, activeHeaders, PAYLOAD_CELL_MAX),
      });
    }
    job.processedRows = job.skipped.length;

    // ── 3. Stage A — profile (retry ×2, null on final failure) ──────────────
    job.status = "profiling";
    let profile: MappingProfile | null = null;
    if (candidates.length > 0) {
      try {
        const sample = sampleRows(candidates, activeHeaders, job.rows);
        const wire = await withRetry(
          () =>
            profileCsv({
              headers: activeHeaders,
              sample_rows: sample,
              total_rows: job.totalRows,
              dropped_empty_columns: droppedEmptyColumns,
            }),
          { attempts: 3, label: "profiling" },
        );
        profile = sanitizeProfile(wire);
        job.profile = profile;
        broadcast(job, { event: "profile", data: profile });
      } catch (err) {
        logger.warn("Profiling failed; proceeding with null profile", {
          jobId: job.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // ── 4. Chunk remaining rows with adaptive batch size ────────────────────
    job.status = "processing";
    const batchSize = computeBatchSize(candidates.map((c) => c.data));
    const batches = chunk(candidates, batchSize);
    job.totalBatches = batches.length;
    broadcast(job, { event: "progress", data: progressOf(job) });

    // ── 5. Stage B — extract batches (bounded concurrency, retry, normalize) ─
    await promisePool(batches, env.BATCH_CONCURRENCY, async (batch) => {
      const expected = batch.map((b) => b.row_index);
      const rawFor = (i: number) => job.rows[i] ?? {};
      let records: CrmRecord[] = [];
      let skipped: SkippedRecord[] = [];

      try {
        const response = await withRetry(() => extractBatch(profile, batch), {
          attempts: 3,
          label: `batch[${expected[0]}..${expected.at(-1)}]`,
        });
        for (const raw of response.records) {
          const { record, skip } = normalizeRecord(
            raw as unknown as Record<string, unknown>,
          );
          if (skip) {
            skipped.push({ row_index: record.row_index, reason: skip, raw: rawFor(record.row_index) });
          } else {
            records.push(record);
          }
        }
        for (const s of response.skipped) {
          skipped.push({ row_index: s.row_index, reason: s.reason, raw: rawFor(s.row_index) });
        }
      } catch (err) {
        logger.warn("Batch extraction failed after retries; skipping its rows", {
          jobId: job.id,
          error: err instanceof Error ? err.message : String(err),
        });
        skipped = expected.map((i) => ({
          row_index: i,
          reason: "AI extraction failed after retries",
          raw: rawFor(i),
        }));
      }

      const reconciled = reconcileIndices(expected, records, skipped, rawFor);
      job.records.push(...reconciled.records);
      job.skipped.push(...reconciled.skipped);
      job.batchesDone += 1;
      job.processedRows += batch.length;

      broadcast(job, {
        event: "batch",
        data: { records: reconciled.records, skipped: reconciled.skipped },
      });
      broadcast(job, { event: "progress", data: progressOf(job) });
    });

    // ── 6. Final invariant enforcement: every row accounted for exactly once ─
    finalizeInvariant(job);

    job.status = "done";
    broadcast(job, { event: "done", data: { summary: summaryOf(job) } });
    for (const channel of job.subscribers) channel.close();
    logger.info("Import job complete", { jobId: job.id, ...summaryOf(job) });
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    logger.error("Pipeline crashed", { jobId: job.id, error: job.error });
    broadcast(job, { event: "error", data: { message: job.error } });
    for (const channel of job.subscribers) channel.close();
  }
}

/** Sample first N + last M candidate rows; truncate every cell for the profiler. */
function sampleRows(
  candidates: BatchRow[],
  activeHeaders: string[],
  rows: Record<string, string>[],
): Record<string, string>[] {
  const picked =
    candidates.length <= SAMPLE_HEAD + SAMPLE_TAIL
      ? candidates
      : [...candidates.slice(0, SAMPLE_HEAD), ...candidates.slice(-SAMPLE_TAIL)];
  return picked.map((c) =>
    buildRowData(rows[c.row_index]!, activeHeaders, SAMPLE_CELL_MAX),
  );
}

/** Guarantee `imported + skipped === totalRows` before declaring the job done. */
function finalizeInvariant(job: Job): void {
  const expected = Array.from({ length: job.totalRows }, (_, i) => i);
  const { records, skipped } = reconcileIndices(
    expected,
    job.records,
    job.skipped,
    (i) => job.rows[i] ?? {},
  );
  job.records = records.sort((a, b) => a.row_index - b.row_index);
  job.skipped = skipped.sort((a, b) => a.row_index - b.row_index);
  if (records.length + skipped.length !== job.totalRows) {
    logger.error("Invariant violation after reconcile", {
      jobId: job.id,
      imported: records.length,
      skipped: skipped.length,
      totalRows: job.totalRows,
    });
  }
}
