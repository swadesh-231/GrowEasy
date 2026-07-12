"use client";

import * as React from "react";
import {
  FileSpreadsheet,
  X,
  ArrowRight,
  Loader2,
  AlertTriangle,
  Wand2,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Stepper, type Step } from "@/components/stepper";
import { UploadDropzone } from "@/components/upload-dropzone";
import { CsvPreviewTable } from "@/components/csv-preview-table";
import { ImportProgress } from "@/components/import-progress";
import { ResultsView } from "@/components/results-view";
import { useImportJob } from "@/hooks/use-import-job";
import { parseCsvFile, CsvError } from "@/lib/csv";
import { uploadCsv, ApiRequestError } from "@/lib/api";
import type { PreviewData } from "@/lib/types";

type Phase =
  | { name: "idle" }
  | { name: "previewing"; preview: PreviewData }
  | { name: "uploading"; preview: PreviewData }
  | { name: "importing"; preview: PreviewData; jobId: string };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const FEATURES = [
  {
    icon: Wand2,
    title: "Any CSV shape",
    body: "Facebook, Google Ads, Excel, CRM exports, or hand-made sheets — even files with no header row.",
  },
  {
    icon: ShieldCheck,
    title: "Validated output",
    body: "Every AI field is re-checked server-side: enums, dates, phones, emails — never trusted blindly.",
  },
  {
    icon: Zap,
    title: "Live results",
    body: "Watch records stream in batch-by-batch with a transparent view of how columns were mapped.",
  },
];

export default function Home() {
  const [phase, setPhase] = React.useState<Phase>({ name: "idle" });
  const [parsing, setParsing] = React.useState(false);

  const jobId = phase.name === "importing" ? phase.jobId : null;
  const job = useImportJob(jobId);

  const step: Step =
    phase.name === "idle"
      ? "upload"
      : phase.name === "previewing" || phase.name === "uploading"
        ? "preview"
        : job.status === "done"
          ? "results"
          : "import";

  const handleSelect = React.useCallback(async (file: File) => {
    setParsing(true);
    try {
      const preview = await parseCsvFile(file);
      setPhase({ name: "previewing", preview });
    } catch (err) {
      const message =
        err instanceof CsvError ? err.message : "Could not read that file.";
      toast.error("Invalid CSV", { description: message });
    } finally {
      setParsing(false);
    }
  }, []);

  const handleConfirm = async () => {
    if (phase.name !== "previewing") return;
    const { preview } = phase;
    setPhase({ name: "uploading", preview });
    try {
      const { jobId } = await uploadCsv(preview.file);
      setPhase({ name: "importing", preview, jobId });
    } catch (err) {
      const message =
        err instanceof ApiRequestError ? err.message : "Upload failed.";
      toast.error("Upload failed", { description: message });
      setPhase({ name: "previewing", preview });
    }
  };

  const reset = () => setPhase({ name: "idle" });

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8">
        <Stepper current={step} />
      </div>

      {phase.name === "idle" && (
        <IdleView parsing={parsing} onSelect={handleSelect} />
      )}

      {(phase.name === "previewing" || phase.name === "uploading") && (
        <PreviewView
          preview={phase.preview}
          uploading={phase.name === "uploading"}
          onConfirm={handleConfirm}
          onCancel={reset}
        />
      )}

      {phase.name === "importing" && (
        <div className="space-y-6">
          {job.status === "error" ? (
            <ErrorCard
              message={job.error ?? "The import failed."}
              onRetry={reset}
            />
          ) : (
            <>
              {job.status !== "done" && <ImportProgress state={job} />}
              {(job.records.length > 0 ||
                job.skipped.length > 0 ||
                job.status === "done") && (
                <ResultsView state={job} onReset={reset} />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function IdleView({
  parsing,
  onSelect,
}: {
  parsing: boolean;
  onSelect: (file: File) => void;
}) {
  return (
    <div className="space-y-8">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
          Turn any lead CSV into clean CRM records
        </h1>
        <p className="mt-3 text-base text-muted-foreground sm:text-lg">
          Drop a file from any source. GrowEasy&apos;s AI infers the columns,
          normalizes the mess, and hands you a tidy, validated import.
        </p>
      </div>

      <div className="relative">
        {parsing && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-background/70 backdrop-blur-sm">
            <span className="inline-flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 animate-spin text-primary" />
              Parsing your CSV…
            </span>
          </div>
        )}
        <UploadDropzone onSelect={onSelect} disabled={parsing} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {FEATURES.map((f) => (
          <Card key={f.title}>
            <CardContent className="p-5">
              <span className="mb-3 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <f.icon className="size-5" />
              </span>
              <p className="font-medium">{f.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function PreviewView({
  preview,
  uploading,
  onConfirm,
  onCancel,
}: {
  preview: PreviewData;
  uploading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileSpreadsheet className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium" title={preview.file.name}>
              {preview.file.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(preview.file.size)} ·{" "}
              {preview.rowCount.toLocaleString()} rows ·{" "}
              {preview.headers.length} columns
            </p>
          </div>
          {!uploading && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remove file"
              onClick={onCancel}
            >
              <X />
            </Button>
          )}
        </CardContent>
      </Card>

      <div>
        <p className="mb-2 text-sm text-muted-foreground">
          Preview — this is your raw file, untouched. Confirm to let AI map it
          into the CRM schema.
        </p>
        <CsvPreviewTable headers={preview.headers} rows={preview.rows} />
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          size="lg"
          onClick={onCancel}
          disabled={uploading}
        >
          Choose a different file
        </Button>
        <Button
          size="lg"
          onClick={onConfirm}
          disabled={uploading}
          data-icon="inline-end"
        >
          {uploading ? (
            <>
              <Loader2 className="animate-spin" />
              Starting import…
            </>
          ) : (
            <>
              Confirm import
              <ArrowRight />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function ErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </span>
        <div>
          <p className="font-medium">Something went wrong</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            {message}
          </p>
        </div>
        <Button onClick={onRetry} data-icon="inline-start">
          <ArrowRight />
          Start over
        </Button>
      </CardContent>
    </Card>
  );
}
