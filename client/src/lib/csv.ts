import Papa from "papaparse";
import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB, MAX_ROWS } from "./constants";
import type { PreviewData } from "./types";

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const SEVEN_DIGITS_RE = /\d{7,}/;
const EXTRA_DATA_KEY = "extra_data";

export class CsvError extends Error {}

/** Mirror of the server's header detection (§Phase 1) — kept intentionally local. */
function detectHeaderRow(firstRow: string[]): boolean {
  if (firstRow.length === 0) return false;
  const cells = firstRow.map((c) => (c ?? "").trim());
  const looksLikeData = cells.some((c) => {
    if (!c) return false;
    if (EMAIL_RE.test(c)) return true;
    if (SEVEN_DIGITS_RE.test(c.replace(/\D/g, ""))) return true;
    if (/[/\-.:]/.test(c) && !Number.isNaN(new Date(c).getTime())) return true;
    return false;
  });
  if (looksLikeData) return false;
  const nonEmpty = cells.filter(Boolean);
  if (nonEmpty.length < Math.ceil(cells.length / 2)) return false;
  const allShort = nonEmpty.every((c) => c.length <= 60);
  const distinct = new Set(nonEmpty).size === nonEmpty.length;
  return allShort && distinct;
}

function normalizeHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    let name = (h ?? "").trim();
    if (!name) name = `column_${i + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return count === 0 ? name : `${name}_${count + 1}`;
  });
}

/** Validate a file's extension and size before doing any parsing work. */
export function validateFile(file: File): void {
  if (!/\.csv$/i.test(file.name)) {
    throw new CsvError("Only .csv files are supported.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new CsvError(`File exceeds the ${MAX_FILE_SIZE_MB}MB limit.`);
  }
  if (file.size === 0) {
    throw new CsvError("The file is empty.");
  }
}

/**
 * Parse a CSV file entirely in the browser (worker thread) for the preview
 * step — no AI, no upload. Applies the same header-detection and ragged-row
 * normalization the backend uses so what you preview is what gets imported.
 */
export function parseCsvFile(file: File): Promise<PreviewData> {
  validateFile(file);

  return new Promise<PreviewData>((resolve, reject) => {
    Papa.parse<string[]>(file, {
      worker: true,
      header: false,
      skipEmptyLines: "greedy",
      delimitersToGuess: [",", ";", "\t", "|"],
      complete: (results) => {
        try {
          const matrix = (results.data as string[][]).filter(
            (r) => Array.isArray(r) && r.length > 0,
          );
          if (matrix.length === 0) {
            reject(new CsvError("The CSV file contains no rows."));
            return;
          }

          const firstRow = matrix[0]!;
          const hasHeader = detectHeaderRow(firstRow);
          const columnCount = matrix.reduce((m, r) => Math.max(m, r.length), 0);

          let headers: string[];
          let dataMatrix: string[][];
          if (hasHeader) {
            const padded = [...firstRow];
            while (padded.length < columnCount) padded.push("");
            headers = normalizeHeaders(padded);
            dataMatrix = matrix.slice(1);
          } else {
            headers = Array.from(
              { length: columnCount },
              (_, i) => `column_${i + 1}`,
            );
            dataMatrix = matrix;
          }

          const namedCount = headers.length;
          const hasOverflow = dataMatrix.some((r) => r.length > namedCount);
          if (hasOverflow) headers = [...headers, EXTRA_DATA_KEY];

          const rows: Record<string, string>[] = dataMatrix.map((cells) => {
            const record: Record<string, string> = {};
            for (let i = 0; i < namedCount; i++) {
              record[headers[i]!] = (cells[i] ?? "").toString();
            }
            if (hasOverflow) {
              record[EXTRA_DATA_KEY] = cells
                .slice(namedCount)
                .filter((c) => c != null && c !== "")
                .join(" | ");
            }
            return record;
          });

          if (rows.length === 0) {
            reject(new CsvError("The CSV file has headers but no data rows."));
            return;
          }
          if (rows.length > MAX_ROWS) {
            reject(
              new CsvError(
                `The file has ${rows.length} rows; the maximum is ${MAX_ROWS}.`,
              ),
            );
            return;
          }

          resolve({ file, headers, rows, rowCount: rows.length });
        } catch (err) {
          reject(
            new CsvError(
              err instanceof Error ? err.message : "Failed to parse CSV.",
            ),
          );
        }
      },
      error: (err: Error) =>
        reject(new CsvError(err.message || "Failed to read the file.")),
    });
  });
}
