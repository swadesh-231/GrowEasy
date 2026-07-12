import { ArrowRight } from "lucide-react";
import { CONFIDENCE_DOT, FIELD_LABELS } from "@/lib/constants";
import type { CrmField, MappingProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

export function MappingChips({ profile }: { profile: MappingProfile }) {
  const mapped = profile.column_map.filter((c) => c.target_field);
  const toNote = profile.column_map.filter(
    (c) => !c.target_field && c.note?.toLowerCase().includes("crm_note"),
  ).length;

  if (mapped.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {mapped.map((c) => {
          const label =
            FIELD_LABELS[c.target_field as CrmField] ?? c.target_field;
          return (
            <span
              key={`${c.header}-${c.target_field}`}
              className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs shadow-sm"
              title={c.note || `${c.confidence} confidence`}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  CONFIDENCE_DOT[c.confidence],
                )}
                aria-hidden
              />
              <span className="max-w-[140px] truncate text-muted-foreground">
                {c.header}
              </span>
              <ArrowRight className="size-3 text-muted-foreground/60" />
              <span className="font-medium">{label}</span>
            </span>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>
          Date format:{" "}
          <span className="font-medium text-foreground">
            {profile.date_format}
          </span>
        </span>
        <span>
          Dial code:{" "}
          <span className="font-medium text-foreground">
            {profile.phone_context}
          </span>
        </span>
        {toNote > 0 && <span>{toNote} column(s) → notes</span>}
      </div>
    </div>
  );
}
