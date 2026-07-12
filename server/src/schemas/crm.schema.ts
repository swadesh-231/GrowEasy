import { z } from "zod";

// ── Fixed vocabularies (the ONLY hardcoded domain vocabulary allowed) ────────

export const CRM_STATUS = [
  "GOOD_LEAD_FOLLOW_UP",
  "DID_NOT_CONNECT",
  "BAD_LEAD",
  "SALE_DONE",
] as const;

export const DATA_SOURCE = [
  "leads_on_demand",
  "meridian_tower",
  "eden_park",
  "varah_swamy",
  "sarjapur_plots",
] as const;

export const CRM_FIELDS = [
  "created_at",
  "name",
  "email",
  "country_code",
  "mobile_without_country_code",
  "company",
  "city",
  "state",
  "country",
  "lead_owner",
  "crm_status",
  "crm_note",
  "data_source",
  "possession_time",
  "description",
] as const;

export type CrmStatus = (typeof CRM_STATUS)[number];
export type DataSource = (typeof DATA_SOURCE)[number];
export type CrmField = (typeof CRM_FIELDS)[number];

// ── Domain types ─────────────────────────────────────────────────────────────

export interface CrmRecord {
  row_index: number;
  created_at: string;
  name: string;
  email: string;
  country_code: string;
  mobile_without_country_code: string;
  company: string;
  city: string;
  state: string;
  country: string;
  lead_owner: string;
  crm_status: CrmStatus | "";
  crm_note: string;
  data_source: DataSource | "";
  possession_time: string;
  description: string;
}

export interface SkippedRecord {
  row_index: number;
  reason: string;
  raw: Record<string, string>;
}

export interface ImportSummary {
  totalRows: number;
  imported: number;
  skipped: number;
}

export type JobStatus = "queued" | "profiling" | "processing" | "done" | "error";

export interface ColumnMapEntry {
  header: string;
  target_field: string | null;
  confidence: "high" | "medium" | "low";
  note: string;
}

export type DateFormat =
  | "DMY"
  | "MDY"
  | "YMD"
  | "ISO"
  | "epoch_s"
  | "epoch_ms"
  | "excel_serial"
  | "mixed"
  | "none";

export interface MappingProfile {
  column_map: ColumnMapEntry[];
  date_format: DateFormat;
  phone_context: string;
  status_vocabulary: { value: string; maps_to: CrmStatus | null }[];
  multi_value_columns: { header: string; separator: string }[];
  junk_row_patterns: string[];
  notes: string;
}

// ── Wire zod schemas (post-parse validation; lenient, coercion done later) ────

export const ColumnMapEntryWireSchema = z.object({
  header: z.string(),
  target_field: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  note: z.string(),
});

export const MappingProfileWireSchema = z.object({
  column_map: z.array(ColumnMapEntryWireSchema),
  date_format: z.enum([
    "DMY",
    "MDY",
    "YMD",
    "ISO",
    "epoch_s",
    "epoch_ms",
    "excel_serial",
    "mixed",
    "none",
  ]),
  phone_context: z.string(),
  status_vocabulary: z.array(
    z.object({ value: z.string(), maps_to: z.string().nullable() }),
  ),
  multi_value_columns: z.array(
    z.object({ header: z.string(), separator: z.string() }),
  ),
  junk_row_patterns: z.array(z.string()),
  notes: z.string(),
});

/** Wire record: every field is a plain string; enum coercion happens in normalize. */
const wireRecordShape = CRM_FIELDS.reduce<Record<string, z.ZodString>>(
  (acc, field) => {
    acc[field] = z.string();
    return acc;
  },
  {},
);

export const AiRecordWireSchema = z.object({
  row_index: z.number().int(),
  ...wireRecordShape,
});

export const AiSkippedWireSchema = z.object({
  row_index: z.number().int(),
  reason: z.string(),
});

export const AiBatchResponseWireSchema = z.object({
  records: z.array(AiRecordWireSchema),
  skipped: z.array(AiSkippedWireSchema),
});

export type AiRecordWire = z.infer<typeof AiRecordWireSchema>;
export type AiBatchResponse = z.infer<typeof AiBatchResponseWireSchema>;
export type MappingProfileWire = z.infer<typeof MappingProfileWireSchema>;
