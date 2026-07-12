import Papa from "papaparse";
import { API_URL, FIELD_LABELS } from "./constants";
import {
  CRM_FIELDS,
  type CrmRecord,
  type UploadResponse,
} from "./types";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly code: string = "INTERNAL",
  ) {
    super(message);
  }
}

/** POST a CSV file to the backend and receive a job id. Typed errors bubble up. */
export async function uploadCsv(file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file);

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/import`, { method: "POST", body: form });
  } catch {
    throw new ApiRequestError(
      "Could not reach the server. Is the backend running?",
      "NETWORK",
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = body?.error;
    throw new ApiRequestError(
      err?.message ?? `Upload failed (${res.status}).`,
      err?.code ?? "INTERNAL",
    );
  }

  return (await res.json()) as UploadResponse;
}

/** SSE endpoint for a job's live progress + incremental results. */
export function streamUrl(jobId: string): string {
  return `${API_URL}/api/import/${jobId}/stream`;
}

/**
 * Serialize imported records to a CRM CSV in exact schema order. Literal `\n`
 * sequences produced by the backend are preserved as-is (they are already two
 * characters, not real newlines), so every record stays a single CSV line.
 */
export function buildCrmCsv(records: CrmRecord[]): string {
  const rows = records.map((r) => {
    const row: Record<string, string> = {};
    for (const field of CRM_FIELDS) row[FIELD_LABELS[field]] = r[field] ?? "";
    return row;
  });
  return Papa.unparse(
    { fields: CRM_FIELDS.map((f) => FIELD_LABELS[f]), data: rows },
    { quotes: true },
  );
}

/** Trigger a client-side download of the CRM CSV. */
export function downloadCrmCsv(records: CrmRecord[], filename = "groweasy-crm.csv") {
  const csv = buildCrmCsv(records);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
