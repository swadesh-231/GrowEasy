/**
 * Prompt-tuning harness. Runs Stage A (profile) + the first extraction batch on
 * any CSV and pretty-prints the result. Iterate on prompts HERE, not in the UI.
 *
 *   bun scripts/try-batch.ts ../samples/real_estate_crm.csv
 */
import { readFileSync } from "node:fs";
import { parseCsvBuffer } from "../src/services/csv.service";
import { profileCsv, extractBatch, type BatchRow } from "../src/services/ai.service";
import { normalizeRecord } from "../src/services/normalize.service";
import { truncateCell } from "../src/utils/text";

const path = process.argv[2];
if (!path) {
  console.error("Usage: bun scripts/try-batch.ts <file.csv>");
  process.exit(1);
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;

function hasContact(values: string[]): boolean {
  return values.some(
    (v) => EMAIL_RE.test(v) || v.replace(/\D/g, "").length >= 7,
  );
}

async function main() {
  const buffer = readFileSync(path!);
  const { headers, rows } = parseCsvBuffer(buffer);
  console.log(`\n📄 ${path}`);
  console.log(`   ${rows.length} data rows × ${headers.length} columns\n`);

  const droppedEmpty = headers.filter((h) =>
    rows.every((r) => (r[h] ?? "").trim() === ""),
  );
  const active = headers.filter((h) => !droppedEmpty.includes(h));

  const candidates: BatchRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const values = active.map((h) => (rows[i]![h] ?? "").trim());
    if (values.every((v) => v === "") || !hasContact(values)) continue;
    const data: Record<string, string> = {};
    for (const h of active) if (rows[i]![h]) data[h] = truncateCell(rows[i]![h]!, 500);
    candidates.push({ row_index: i, data });
  }

  console.log("⏳ Stage A — profiling…\n");
  const sample = candidates.slice(0, 15).map((c) => c.data);
  const profile = await profileCsv({
    headers: active,
    sample_rows: sample,
    total_rows: rows.length,
    dropped_empty_columns: droppedEmpty,
  });

  console.log("🗺  Column map:");
  for (const c of profile.column_map) {
    const arrow = c.target_field ?? "—";
    console.log(`   ${c.header.padEnd(24)} → ${String(arrow).padEnd(28)} (${c.confidence})`);
  }
  console.log(`\n   date_format:   ${profile.date_format}`);
  console.log(`   phone_context: ${profile.phone_context}`);
  console.log(`   statuses:      ${profile.status_vocabulary.map((s) => `${s.value}→${s.maps_to}`).join(", ") || "—"}`);
  console.log(`   notes:         ${profile.notes}\n`);

  console.log("⏳ Stage B — extracting first batch…\n");
  const batch = candidates.slice(0, 10);
  const response = await extractBatch(profile as never, batch);

  console.log("✅ Records:");
  for (const raw of response.records) {
    const { record, skip } = normalizeRecord(raw as unknown as Record<string, unknown>);
    if (skip) {
      console.log(`   [${record.row_index}] SKIP → ${skip}`);
      continue;
    }
    console.log(
      `   [${record.row_index}] ${record.name.padEnd(20)} ${record.email.padEnd(28)} ${record.country_code}${record.mobile_without_country_code.padEnd(12)} ${record.crm_status.padEnd(20)} ${record.data_source}`,
    );
    if (record.crm_note) console.log(`        note: ${record.crm_note}`);
  }
  if (response.skipped.length) {
    console.log("\n⏭  AI-skipped:");
    for (const s of response.skipped) console.log(`   [${s.row_index}] ${s.reason}`);
  }
  console.log();
}

main().catch((err) => {
  console.error("Harness failed:", err);
  process.exit(1);
});
