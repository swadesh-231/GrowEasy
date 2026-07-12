"use client";

import { Loader2, Wand2, CheckCircle2, XCircle } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { MappingChips } from "@/components/mapping-chips";
import type { ImportJobState } from "@/hooks/use-import-job";

const STATUS_COPY: Record<string, string> = {
  queued: "Queued…",
  profiling: "Analyzing your columns with AI…",
  processing: "Extracting and normalizing records…",
  done: "Import complete",
  error: "Import failed",
};

export function ImportProgress({ state }: { state: ImportJobState }) {
  const { progress, profile, status } = state;
  const total = progress.totalRows || 1;
  const pct = Math.round((progress.processedRows / total) * 100);
  const indeterminate = status === "profiling" && progress.processedRows === 0;

  return (
    <div className="space-y-5" aria-live="polite">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin text-primary" />
              {STATUS_COPY[status] ?? "Working…"}
            </CardTitle>
            <span className="text-sm font-medium tabular-nums text-muted-foreground">
              {progress.processedRows.toLocaleString()} /{" "}
              {progress.totalRows.toLocaleString()} rows
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Progress value={indeterminate ? null : pct} />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">
              {progress.totalBatches > 0
                ? `Batch ${progress.batchesDone} of ${progress.totalBatches}`
                : "Preparing batches…"}
            </span>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-4" />
                <span className="font-medium tabular-nums">
                  {progress.imported.toLocaleString()}
                </span>
                imported
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <XCircle className="size-4" />
                <span className="font-medium tabular-nums">
                  {progress.skipped.toLocaleString()}
                </span>
                skipped
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wand2 className="size-4 text-primary" />
            How the AI mapped your file
          </CardTitle>
        </CardHeader>
        <CardContent>
          {profile ? (
            <MappingChips profile={profile} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-7 w-32 rounded-full" />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
