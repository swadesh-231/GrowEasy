import { env } from "../config/env";

/** Clamp a number into an inclusive range. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Split an array into contiguous chunks of at most `size`. Pure & testable. */
export function chunk<T>(items: T[], size: number): T[][] {
  if (size < 1) throw new Error("chunk size must be >= 1");
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/**
 * Adaptive batch sizing (§4.7). A wide, verbose file must send fewer rows per
 * AI call to stay within a sane token budget; a narrow file can send the full
 * `BATCH_SIZE`. Deterministic function of the row payloads → unit-testable.
 *
 *   batchSize = clamp(floor(60_000 / avgRowJsonLength), 5, BATCH_SIZE)
 */
export function computeBatchSize(
  rows: unknown[],
  upperBound: number = env.BATCH_SIZE,
): number {
  if (rows.length === 0) return upperBound;
  const totalLen = rows.reduce<number>(
    (sum, r) => sum + JSON.stringify(r).length,
    0,
  );
  const avg = totalLen / rows.length;
  if (avg <= 0) return upperBound;
  return clamp(Math.floor(60_000 / avg), 5, upperBound);
}

/**
 * Bounded promise pool — runs `worker` over `items` with at most `concurrency`
 * in flight, preserving result order. Avoids a dependency and keeps the whole
 * batch pipeline back-pressured.
 */
export async function promisePool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function run(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]!, index);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    run,
  );
  await Promise.all(workers);
  return results;
}
