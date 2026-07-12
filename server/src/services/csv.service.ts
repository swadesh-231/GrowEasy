import Papa from "papaparse";
import { env } from "../config/env";
import { ApiError } from "../utils/api-error";
import { stripBom } from "../utils/text";

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const SEVEN_DIGITS_RE = /\d{7,}/;
const EXTRA_DATA_KEY = "extra_data";

/**
 * Decide whether row 0 is a header row or the file is headerless.
 * A header row carries no *data* signals: no email, no long digit run, not a
 * date, and its cells are short, distinct, non-empty labels. Anything that
 * looks like real data means the file has no header → synthesize column_1..N.
 * Pure & unit-tested.
 */
export function detectHeaderRow(firstRow: string[]): boolean {
  if (firstRow.length === 0) return false;
  const cells = firstRow.map((c) => (c ?? "").trim());

  const looksLikeData = cells.some((c) => {
    if (!c) return false;
    if (EMAIL_RE.test(c)) return true;
    if (SEVEN_DIGITS_RE.test(c.replace(/\D/g, ""))) return true;
    // A cell that parses as a date is data, not a label — but ignore pure
    // short words that Date() liberally accepts (e.g. "May", "Name").
    if (/[\/\-.:]/.test(c) && !Number.isNaN(new Date(c).getTime())) return true;
    return false;
  });
  if (looksLikeData) return false; // real data present → this is NOT a header row

  const nonEmpty = cells.filter(Boolean);
  if (nonEmpty.length < Math.ceil(cells.length / 2)) return false; // too many blanks
  const allShort = nonEmpty.every((c) => c.length <= 60);
  const distinct = new Set(nonEmpty).size === nonEmpty.length;
  return allShort && distinct;
}

/** Normalize a raw header list: trim, fill blanks, dedupe with numeric suffix. */
export function normalizeHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    let name = (h ?? "").trim();
    if (!name) name = `column_${i + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return count === 0 ? name : `${name}_${count + 1}`;
  });
}

/**
 * Parse an uploaded CSV buffer into normalized `{ headers, rows }`.
 * Backend is the source of truth — mirrors the client preview rules but is
 * authoritative. Handles BOM, delimiter auto-detection, headerless files,
 * duplicate/blank headers, and ragged rows.
 */
export function parseCsvBuffer(buffer: Buffer): ParsedCsv {
  const text = stripBom(buffer.toString("utf-8"));

  const result = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: "greedy",
    // Auto-detect among comma, semicolon, tab, and pipe.
    delimitersToGuess: [",", ";", "\t", "|"],
  });

  const matrix = (result.data as string[][]).filter(
    (row) => Array.isArray(row) && row.length > 0,
  );
  if (matrix.length === 0) {
    throw new ApiError(400, "EMPTY_CSV", "The CSV file contains no rows.");
  }

  const firstRow = matrix[0]!;
  const hasHeader = detectHeaderRow(firstRow);

  const columnCount = matrix.reduce((max, r) => Math.max(max, r.length), 0);
  let headers: string[];
  let dataMatrix: string[][];

  if (hasHeader) {
    const padded = [...firstRow];
    while (padded.length < columnCount) padded.push("");
    headers = normalizeHeaders(padded);
    dataMatrix = matrix.slice(1);
  } else {
    headers = Array.from({ length: columnCount }, (_, i) => `column_${i + 1}`);
    dataMatrix = matrix;
  }

  // Ragged rows: pad short rows; overflow extras into a single extra_data col.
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
    throw new ApiError(400, "EMPTY_CSV", "The CSV file has headers but no data rows.");
  }
  if (rows.length > env.MAX_ROWS) {
    throw new ApiError(
      422,
      "TOO_MANY_ROWS",
      `The file has ${rows.length} rows; the maximum is ${env.MAX_ROWS}.`,
    );
  }

  return { headers, rows };
}
