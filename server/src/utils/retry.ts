import { AiError } from "./api-error";
import { logger } from "./logger";

export interface RetryOptions {
  attempts?: number;
  /** Base backoff in ms; grows geometrically (1s → 3s → 9s) plus jitter. */
  baseDelayMs?: number;
  factor?: number;
  /** Minimum wait honored for rate limits, even if Retry-After is smaller. */
  minRateLimitMs?: number;
  label?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Extract a Retry-After hint (ms) from an OpenAI/HTTP error when present.
 * Supports both `AiError.retryAfterMs` and SDK errors exposing headers.
 */
function retryAfterFromError(err: unknown): number | undefined {
  if (err instanceof AiError && err.retryAfterMs != null) return err.retryAfterMs;
  const anyErr = err as { status?: number; headers?: Record<string, string> };
  const header = anyErr?.headers?.["retry-after"];
  if (header) {
    const secs = Number(header);
    if (!Number.isNaN(secs)) return secs * 1000;
  }
  return undefined;
}

function isRateLimit(err: unknown): boolean {
  return (err as { status?: number })?.status === 429;
}

/**
 * Client errors other than 429 (400 bad request, 401 auth, 403, 404) will
 * never succeed on retry — fail fast instead of burning the backoff budget.
 * AiError (refusal / empty / schema mismatch) has no status and stays retryable.
 */
function isNonRetryable(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 429;
}

/**
 * Retry an async operation with exponential backoff + jitter. Rate limits
 * (429) honor `Retry-After` with a configurable floor. The final failure is
 * rethrown so callers can decide how to degrade (e.g. skip a batch).
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: RetryOptions = {},
): Promise<T> {
  const {
    attempts = 3,
    baseDelayMs = 1000,
    factor = 3,
    minRateLimitMs = 10_000,
    label = "operation",
  } = opts;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === attempts || isNonRetryable(err)) break;

      let delay: number;
      if (isRateLimit(err)) {
        delay = Math.max(retryAfterFromError(err) ?? 0, minRateLimitMs);
      } else {
        const backoff = baseDelayMs * Math.pow(factor, attempt - 1);
        const jitter = Math.random() * baseDelayMs;
        delay = backoff + jitter;
      }
      logger.warn(`${label} failed (attempt ${attempt}/${attempts}), retrying`, {
        delayMs: Math.round(delay),
        error: err instanceof Error ? err.message : String(err),
      });
      await sleep(delay);
    }
  }
  throw lastErr;
}
