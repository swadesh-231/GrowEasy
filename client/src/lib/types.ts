// Wire contracts mirrored from the server (`schemas/crm.schema.ts`).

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

export type CrmField = (typeof CRM_FIELDS)[number];
export type CrmStatus = (typeof CRM_STATUS)[number];
export type DataSource = (typeof DATA_SOURCE)[number];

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

export type JobStatus =
  | "queued"
  | "profiling"
  | "processing"
  | "done"
  | "error";

export interface ColumnMapEntry {
  header: string;
  target_field: string | null;
  confidence: "high" | "medium" | "low";
  note: string;
}

export interface MappingProfile {
  column_map: ColumnMapEntry[];
  date_format: string;
  phone_context: string;
  status_vocabulary: { value: string; maps_to: CrmStatus | null }[];
  multi_value_columns: { header: string; separator: string }[];
  junk_row_patterns: string[];
  notes: string;
}

export interface ProgressPayload {
  processedRows: number;
  totalRows: number;
  batchesDone: number;
  totalBatches: number;
  imported: number;
  skipped: number;
}

// ── Client-side preview shape ────────────────────────────────────────────────

export interface PreviewData {
  file: File;
  headers: string[];
  rows: Record<string, string>[];
  rowCount: number;
}

// ── API responses ────────────────────────────────────────────────────────────

export interface UploadResponse {
  jobId: string;
  totalRows: number;
  headers: string[];
}

export interface ApiErrorShape {
  code: string;
  message: string;
}
