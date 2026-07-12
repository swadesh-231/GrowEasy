import type { CrmField, CrmStatus } from "./types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const MAX_FILE_SIZE_MB = 5;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const MAX_ROWS = 2000;

/** Threshold above which preview/results tables switch to virtualized rows. */
export const VIRTUALIZE_THRESHOLD = 100;

/** Human-friendly labels for the 15 CRM columns (results table headers). */
export const FIELD_LABELS: Record<CrmField, string> = {
  created_at: "Created At",
  name: "Name",
  email: "Email",
  country_code: "Code",
  mobile_without_country_code: "Mobile",
  company: "Company",
  city: "City",
  state: "State",
  country: "Country",
  lead_owner: "Lead Owner",
  crm_status: "Status",
  crm_note: "Note",
  data_source: "Source",
  possession_time: "Possession",
  description: "Description",
};

/** Badge palette for crm_status — audited in both light and dark themes. */
export const STATUS_STYLES: Record<
  CrmStatus,
  { label: string; className: string }
> = {
  SALE_DONE: {
    label: "Sale Done",
    className:
      "bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  },
  GOOD_LEAD_FOLLOW_UP: {
    label: "Follow Up",
    className:
      "bg-blue-500/12 text-blue-700 ring-blue-500/25 dark:text-blue-300",
  },
  DID_NOT_CONNECT: {
    label: "No Connect",
    className:
      "bg-amber-500/15 text-amber-700 ring-amber-500/30 dark:text-amber-300",
  },
  BAD_LEAD: {
    label: "Bad Lead",
    className: "bg-red-500/12 text-red-700 ring-red-500/25 dark:text-red-300",
  },
};

export const CONFIDENCE_DOT: Record<
  "high" | "medium" | "low",
  string
> = {
  high: "bg-emerald-500",
  medium: "bg-amber-500",
  low: "bg-muted-foreground/40",
};
