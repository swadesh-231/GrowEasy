import { CRM_FIELDS } from "./crm.schema";

/**
 * Hand-written JSON Schemas for OpenAI Structured Outputs (`strict: true`).
 *
 * Strict mode requires: every property listed in `required`, and
 * `additionalProperties: false` on every object. We author these by hand
 * (rather than deriving from zod) to guarantee full control over strict
 * compliance and to avoid `$ref`/unsupported-keyword surprises. The zod
 * schemas in `crm.schema.ts` re-validate the parsed result as a second gate.
 */

type JsonSchema = Record<string, unknown>;

const str: JsonSchema = { type: "string" };
const nullableStr: JsonSchema = { type: ["string", "null"] };

// One string property per CRM field, all required.
const recordProps: Record<string, JsonSchema> = {
  row_index: { type: "integer" },
};
for (const field of CRM_FIELDS) recordProps[field] = str;

const recordSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: recordProps,
  required: ["row_index", ...CRM_FIELDS],
};

const skippedSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: { row_index: { type: "integer" }, reason: str },
  required: ["row_index", "reason"],
};

export const EXTRACTION_JSON_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    records: { type: "array", items: recordSchema },
    skipped: { type: "array", items: skippedSchema },
  },
  required: ["records", "skipped"],
};

const columnMapEntrySchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    header: str,
    target_field: nullableStr,
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    note: str,
  },
  required: ["header", "target_field", "confidence", "note"],
};

const statusVocabSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: { value: str, maps_to: nullableStr },
  required: ["value", "maps_to"],
};

const multiValueSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: { header: str, separator: str },
  required: ["header", "separator"],
};

export const PROFILE_JSON_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    column_map: { type: "array", items: columnMapEntrySchema },
    date_format: {
      type: "string",
      enum: [
        "DMY",
        "MDY",
        "YMD",
        "ISO",
        "epoch_s",
        "epoch_ms",
        "excel_serial",
        "mixed",
        "none",
      ],
    },
    phone_context: str,
    status_vocabulary: { type: "array", items: statusVocabSchema },
    multi_value_columns: { type: "array", items: multiValueSchema },
    junk_row_patterns: { type: "array", items: str },
    notes: str,
  },
  required: [
    "column_map",
    "date_format",
    "phone_context",
    "status_vocabulary",
    "multi_value_columns",
    "junk_row_patterns",
    "notes",
  ],
};
