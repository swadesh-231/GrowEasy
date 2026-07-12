import {
  CRM_FIELDS,
  CRM_STATUS,
  DATA_SOURCE,
  type CrmRecord,
  type CrmStatus,
  type DataSource,
  type SkippedRecord,
} from "../schemas/crm.schema";
import { escapeNewlines } from "../utils/text";
import { isJsParseableDate } from "../utils/dates";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COUNTRY_CODE_RE = /^\+\d{1,4}$/;

const STATUS_LOOKUP = new Map<string, CrmStatus>(
  CRM_STATUS.map((s) => [s.toLowerCase(), s]),
);
const SOURCE_LOOKUP = new Map<string, DataSource>(
  DATA_SOURCE.map((s) => [s.toLowerCase(), s]),
);

export const NO_CONTACT_REASON = "no email or mobile number";

/** Build an all-empty CRM record for a given row index. */
function emptyRecord(rowIndex: number): CrmRecord {
  const base = { row_index: rowIndex } as CrmRecord;
  for (const f of CRM_FIELDS) (base as unknown as Record<string, string>)[f] = "";
  return base;
}

function appendNote(current: string, addition: string): string {
  if (!addition) return current;
  return current ? `${current}; ${addition}` : addition;
}

export interface NormalizedResult {
  record: CrmRecord;
  /** Non-null when the record must be reclassified as skipped. */
  skip: string | null;
}

/**
 * Normalize + validate a single AI record — the model-agnostic safety layer
 * (§4.6). Everything the model claims is re-checked here; validity is enforced,
 * never hoped for. Pure & unit-tested.
 */
export function normalizeRecord(raw: Record<string, unknown>): NormalizedResult {
  const rowIndex = Number(raw.row_index ?? -1);
  const record = emptyRecord(rowIndex);

  // Base pass: coerce to trimmed, newline-escaped strings; drop unknown keys.
  for (const field of CRM_FIELDS) {
    const value = raw[field];
    const str = value == null ? "" : String(value);
    (record as unknown as Record<string, string>)[field] = escapeNewlines(str.trim());
  }

  // Enum coercion (case-insensitive), anything else → "".
  record.crm_status = STATUS_LOOKUP.get(record.crm_status.toLowerCase()) ?? "";
  record.data_source = SOURCE_LOOKUP.get(record.data_source.toLowerCase()) ?? "";

  // created_at: hard rule 3 — must be JS-parseable, else blank.
  if (record.created_at && !isJsParseableDate(record.created_at)) {
    record.created_at = "";
  }

  // email: lowercase + validate; invalid text preserved in crm_note.
  if (record.email) {
    const email = record.email.toLowerCase();
    if (EMAIL_RE.test(email)) {
      record.email = email;
    } else {
      record.crm_note = appendNote(record.crm_note, `Invalid email: ${record.email}`);
      record.email = "";
    }
  }

  // mobile: digits only, keep only a plausible 5–15 digit number.
  const digits = record.mobile_without_country_code.replace(/\D/g, "");
  record.mobile_without_country_code =
    digits.length >= 5 && digits.length <= 15 ? digits : "";

  // country_code: strict "+" + 1–4 digits, else drop.
  if (!COUNTRY_CODE_RE.test(record.country_code)) record.country_code = "";
  // A country code is meaningless without a national number.
  if (!record.mobile_without_country_code) record.country_code = "";

  const skip =
    record.email === "" && record.mobile_without_country_code === ""
      ? NO_CONTACT_REASON
      : null;

  return { record, skip };
}

/**
 * Enforce the invariant: every expected row index appears exactly once across
 * `records ∪ skipped`. Records win over skips; the first occurrence wins over
 * duplicates; indices the AI never returned become skips. Pure & unit-tested.
 */
export function reconcileIndices(
  expected: number[],
  records: CrmRecord[],
  skipped: SkippedRecord[],
  rawFor: (index: number) => Record<string, string>,
): { records: CrmRecord[]; skipped: SkippedRecord[] } {
  const expectedSet = new Set(expected);
  const seen = new Set<number>();

  const outRecords: CrmRecord[] = [];
  for (const r of records) {
    if (expectedSet.has(r.row_index) && !seen.has(r.row_index)) {
      seen.add(r.row_index);
      outRecords.push(r);
    }
  }

  const outSkipped: SkippedRecord[] = [];
  for (const s of skipped) {
    if (expectedSet.has(s.row_index) && !seen.has(s.row_index)) {
      seen.add(s.row_index);
      outSkipped.push(s);
    }
  }

  for (const index of expected) {
    if (!seen.has(index)) {
      outSkipped.push({
        row_index: index,
        reason: "not returned by AI",
        raw: rawFor(index),
      });
    }
  }

  return { records: outRecords, skipped: outSkipped };
}
