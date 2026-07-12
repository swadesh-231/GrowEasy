import { describe, expect, test } from "bun:test";

import { splitPhone } from "../src/utils/phone";
import { isJsParseableDate } from "../src/utils/dates";
import { chunk, clamp, computeBatchSize } from "../src/utils/batch";
import { truncateCell, escapeNewlines } from "../src/utils/text";
import {
  detectHeaderRow,
  normalizeHeaders,
} from "../src/services/csv.service";
import {
  normalizeRecord,
  reconcileIndices,
  NO_CONTACT_REASON,
} from "../src/services/normalize.service";
import { CRM_FIELDS, type CrmRecord } from "../src/schemas/crm.schema";

// Helper: build a raw AI record with sensible defaults.
function rawRecord(overrides: Record<string, unknown>): Record<string, unknown> {
  const base: Record<string, unknown> = { row_index: 0 };
  for (const f of CRM_FIELDS) base[f] = "";
  return { ...base, ...overrides };
}

describe("splitPhone", () => {
  test("splits +91 Indian numbers", () => {
    expect(splitPhone("+919876543210")).toEqual({
      country_code: "+91",
      mobile_without_country_code: "9876543210",
    });
  });
  test("splits +1 US numbers", () => {
    expect(splitPhone("+14155550134")).toEqual({
      country_code: "+1",
      mobile_without_country_code: "4155550134",
    });
  });
  test("splits +44 UK numbers with spaces", () => {
    expect(splitPhone("+44 20 7946 0958")).toEqual({
      country_code: "+44",
      mobile_without_country_code: "2079460958",
    });
  });
  test("handles 00 international prefix", () => {
    expect(splitPhone("00919876543210")).toEqual({
      country_code: "+91",
      mobile_without_country_code: "9876543210",
    });
  });
  test("strips p: / tel: label prefixes", () => {
    expect(splitPhone("p:+919876543210").country_code).toBe("+91");
    expect(splitPhone("tel:+14155550134").country_code).toBe("+1");
  });
  test("drops a single leading zero using context code", () => {
    expect(splitPhone("09876543210", "+91")).toEqual({
      country_code: "+91",
      mobile_without_country_code: "9876543210",
    });
  });
  test("applies context code to a bare national number", () => {
    expect(splitPhone("(415) 555-0134", "+1")).toEqual({
      country_code: "+1",
      mobile_without_country_code: "4155550134",
    });
  });
  test("preserves digits when it cannot split confidently", () => {
    const r = splitPhone("+9991234");
    expect(r.mobile_without_country_code).toBe("9991234");
  });
  test("returns empty for junk", () => {
    expect(splitPhone("")).toEqual({ country_code: "", mobile_without_country_code: "" });
    expect(splitPhone("abc")).toEqual({ country_code: "", mobile_without_country_code: "" });
  });
});

describe("isJsParseableDate", () => {
  test("accepts canonical output format", () => {
    expect(isJsParseableDate("2025-12-31 10:15:00")).toBe(true);
  });
  test("accepts ISO 8601", () => {
    expect(isJsParseableDate("2026-06-29T10:15:00+0000")).toBe(true);
  });
  test("rejects unparseable text and empty", () => {
    expect(isJsParseableDate("not a date")).toBe(false);
    expect(isJsParseableDate("")).toBe(false);
  });
});

describe("normalizeRecord", () => {
  test("coerces crm_status case-insensitively", () => {
    expect(normalizeRecord(rawRecord({ crm_status: "sale_done", email: "a@b.com" })).record.crm_status).toBe("SALE_DONE");
    expect(normalizeRecord(rawRecord({ crm_status: "GOOD_LEAD_FOLLOW_UP", email: "a@b.com" })).record.crm_status).toBe("GOOD_LEAD_FOLLOW_UP");
  });
  test("blanks unknown enum values", () => {
    expect(normalizeRecord(rawRecord({ crm_status: "hot lead", email: "a@b.com" })).record.crm_status).toBe("");
    expect(normalizeRecord(rawRecord({ data_source: "facebook", email: "a@b.com" })).record.data_source).toBe("");
  });
  test("keeps valid data_source", () => {
    expect(normalizeRecord(rawRecord({ data_source: "eden_park", email: "a@b.com" })).record.data_source).toBe("eden_park");
  });
  test("escapes newlines in every field", () => {
    const r = normalizeRecord(rawRecord({ crm_note: "line1\nline2\r\nline3", email: "a@b.com" }));
    expect(r.record.crm_note).toBe("line1\\nline2\\nline3");
  });
  test("enforces final skip when no contact info", () => {
    const r = normalizeRecord(rawRecord({ name: "Ghost" }));
    expect(r.skip).toBe(NO_CONTACT_REASON);
  });
  test("does not skip when email present", () => {
    expect(normalizeRecord(rawRecord({ email: "a@b.com" })).skip).toBeNull();
  });
  test("lowercases valid email; moves invalid to note", () => {
    expect(normalizeRecord(rawRecord({ email: "Foo@Bar.COM" })).record.email).toBe("foo@bar.com");
    const bad = normalizeRecord(rawRecord({ email: "not-an-email", mobile_without_country_code: "9876543210" }));
    expect(bad.record.email).toBe("");
    expect(bad.record.crm_note).toContain("Invalid email");
  });
  test("keeps only 5-15 digit mobiles; strips separators", () => {
    expect(normalizeRecord(rawRecord({ mobile_without_country_code: "98765 43210", country_code: "+91" })).record.mobile_without_country_code).toBe("9876543210");
    expect(normalizeRecord(rawRecord({ mobile_without_country_code: "12", country_code: "+91" })).record.mobile_without_country_code).toBe("");
  });
  test("validates country_code format and drops it without a mobile", () => {
    expect(normalizeRecord(rawRecord({ country_code: "91", mobile_without_country_code: "9876543210" })).record.country_code).toBe("");
    expect(normalizeRecord(rawRecord({ country_code: "+91", email: "a@b.com" })).record.country_code).toBe("");
  });
  test("blanks unparseable created_at", () => {
    expect(normalizeRecord(rawRecord({ created_at: "banana", email: "a@b.com" })).record.created_at).toBe("");
    expect(normalizeRecord(rawRecord({ created_at: "2025-12-31 10:15:00", email: "a@b.com" })).record.created_at).toBe("2025-12-31 10:15:00");
  });
  test("strips unknown keys from the model output", () => {
    const r = normalizeRecord(rawRecord({ email: "a@b.com", hallucinated: "x" }));
    expect("hallucinated" in r.record).toBe(false);
  });
});

describe("reconcileIndices", () => {
  const rawFor = (i: number) => ({ id: String(i) });
  test("dedupes records (first wins) and fills missing indices", () => {
    const records = [
      { row_index: 0 } as CrmRecord,
      { row_index: 0 } as CrmRecord, // duplicate
    ];
    const skipped = [{ row_index: 1, reason: "empty row", raw: {} }];
    const out = reconcileIndices([0, 1, 2], records, skipped, rawFor);
    expect(out.records).toHaveLength(1);
    expect(out.skipped.map((s) => s.row_index).sort()).toEqual([1, 2]);
    expect(out.skipped.find((s) => s.row_index === 2)?.reason).toBe("not returned by AI");
  });
  test("record wins over a skip for the same index", () => {
    const out = reconcileIndices(
      [0],
      [{ row_index: 0 } as CrmRecord],
      [{ row_index: 0, reason: "x", raw: {} }],
      rawFor,
    );
    expect(out.records).toHaveLength(1);
    expect(out.skipped).toHaveLength(0);
  });
});

describe("detectHeaderRow & normalizeHeaders", () => {
  test("recognizes a real header row", () => {
    expect(detectHeaderRow(["Name", "Email", "Phone", "City"])).toBe(true);
  });
  test("recognizes a headerless data row", () => {
    expect(detectHeaderRow(["2026-06-15", "Anil Kumar", "anil@x.com", "+91 98765 43210"])).toBe(false);
  });
  test("dedupes and fills blank headers", () => {
    expect(normalizeHeaders(["Name", "Name", "", "Email"])).toEqual([
      "Name",
      "Name_2",
      "column_3",
      "Email",
    ]);
  });
});

describe("batch & text utils", () => {
  test("chunk splits into contiguous groups", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  test("clamp bounds values", () => {
    expect(clamp(100, 5, 25)).toBe(25);
    expect(clamp(1, 5, 25)).toBe(5);
  });
  test("computeBatchSize shrinks for wide rows, caps for narrow", () => {
    const narrow = Array.from({ length: 50 }, () => ({ a: "x", b: "y" }));
    expect(computeBatchSize(narrow, 25)).toBe(25);
    const wide = Array.from({ length: 50 }, () => ({ big: "z".repeat(4000) }));
    expect(computeBatchSize(wide, 25)).toBeLessThan(25);
    expect(computeBatchSize(wide, 25)).toBeGreaterThanOrEqual(5);
  });
  test("truncateCell caps length and marks truncation", () => {
    const out = truncateCell("a".repeat(600), 500);
    expect(out.length).toBeLessThanOrEqual(500 + 20);
    expect(out.endsWith("…[truncated]")).toBe(true);
    expect(truncateCell("short", 500)).toBe("short");
  });
  test("escapeNewlines converts all line breaks to literal \\n", () => {
    expect(escapeNewlines("a\nb\r\nc\rd")).toBe("a\\nb\\nc\\nd");
  });
});
