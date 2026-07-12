"use client";

import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, RotateCcw, ChevronRight, Inbox } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { downloadCrmCsv } from "@/lib/api";
import {
  CRM_FIELDS,
  type CrmRecord,
  type CrmStatus,
  type SkippedRecord,
} from "@/lib/types";
import {
  FIELD_LABELS,
  STATUS_STYLES,
  VIRTUALIZE_THRESHOLD,
} from "@/lib/constants";
import type { ImportJobState } from "@/hooks/use-import-job";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 44;

function StatusBadge({ status }: { status: CrmStatus | "" }) {
  if (!status)
    return <span className="text-muted-foreground/50">—</span>;
  const style = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        style.className,
      )}
    >
      {style.label}
    </span>
  );
}

function SummaryCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className={cn("mt-1 font-heading text-2xl font-semibold tabular-nums", accent)}>
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

function ImportedTable({ records }: { records: CrmRecord[] }) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const virtualize = records.length > VIRTUALIZE_THRESHOLD;
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual manages its own subscriptions; React Compiler safely skips it.
  const virtualizer = useVirtualizer({
    count: records.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    enabled: virtualize,
  });
  const items = virtualizer.getVirtualItems();
  const padTop = virtualize && items.length ? items[0]!.start : 0;
  const padBottom =
    virtualize && items.length
      ? virtualizer.getTotalSize() - items[items.length - 1]!.end
      : 0;

  const renderRow = (r: CrmRecord, i: number) => (
    <tr
      key={r.row_index}
      className={cn("border-b last:border-0", i % 2 === 1 ? "bg-muted/30" : "bg-background")}
      style={{ height: ROW_HEIGHT }}
    >
      {CRM_FIELDS.map((f) => (
        <td key={f} className="max-w-[220px] truncate px-3 text-sm" title={String(r[f] ?? "")}>
          {f === "crm_status" ? (
            <StatusBadge status={r.crm_status} />
          ) : f === "country_code" ? (
            <span className="tabular-nums">{r[f] || <span className="text-muted-foreground/50">—</span>}</span>
          ) : (
            r[f] || <span className="text-muted-foreground/50">—</span>
          )}
        </td>
      ))}
    </tr>
  );

  if (records.length === 0)
    return <EmptyState icon={<Inbox />} title="No records imported yet" />;

  return (
    <div className="overflow-hidden rounded-xl border">
      <div ref={scrollRef} className="max-h-[60vh] overflow-auto">
        <table className="w-full min-w-max border-collapse">
          <thead className="sticky top-0 z-10 bg-background">
            <tr className="border-b">
              {CRM_FIELDS.map((f) => (
                <th key={f} className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">
                  {FIELD_LABELS[f]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {virtualize ? (
              <>
                {padTop > 0 && <tr style={{ height: padTop }} aria-hidden />}
                {items.map((vi) => renderRow(records[vi.index]!, vi.index))}
                {padBottom > 0 && <tr style={{ height: padBottom }} aria-hidden />}
              </>
            ) : (
              records.map((r, i) => renderRow(r, i))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SkippedRow({ item }: { item: SkippedRecord }) {
  const [open, setOpen] = React.useState(false);
  const entries = Object.entries(item.raw).filter(([, v]) => v !== "");
  return (
    <div className="border-b last:border-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40"
      >
        <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">
          Row {item.row_index + 1}
        </span>
        <span className="text-sm">{item.reason}</span>
      </button>
      {open && (
        <div className="grid gap-1 bg-muted/30 px-4 py-3 pl-11 text-xs sm:grid-cols-2">
          {entries.length === 0 ? (
            <span className="text-muted-foreground">(empty row)</span>
          ) : (
            entries.map(([k, v]) => (
              <div key={k} className="flex gap-1.5">
                <span className="shrink-0 font-medium text-muted-foreground">{k}:</span>
                <span className="truncate" title={v}>{v}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function EmptyState({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
      <span className="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground [&_svg]:size-6">
        {icon}
      </span>
      <p className="text-sm font-medium text-muted-foreground">{title}</p>
    </div>
  );
}

export function ResultsView({
  state,
  onReset,
}: {
  state: ImportJobState;
  onReset: () => void;
}) {
  const { records, skipped, progress } = state;
  const done = state.status === "done";
  const total = (state.summary?.totalRows ?? progress.totalRows) || 0;
  const imported = records.length;
  const skippedCount = skipped.length;
  const successRate = total > 0 ? Math.round((imported / total) * 100) : 0;

  const handleDownload = () => {
    downloadCrmCsv(records);
    toast.success("CRM CSV downloaded", {
      description: `${imported.toLocaleString()} records exported.`,
    });
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard label="Total rows" value={total.toLocaleString()} />
        <SummaryCard
          label="Imported"
          value={imported.toLocaleString()}
          accent="text-emerald-600 dark:text-emerald-400"
        />
        <SummaryCard label="Skipped" value={skippedCount.toLocaleString()} />
        <SummaryCard label="Success rate" value={`${successRate}%`} />
      </div>

      <Tabs defaultValue="imported" className="w-full">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              <TabsTrigger value="imported">
                Imported
                <Badge variant="muted" className="ml-1">
                  {imported}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="skipped">
                Skipped
                <Badge variant="muted" className="ml-1">
                  {skippedCount}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="lg"
                onClick={handleDownload}
                disabled={!done || imported === 0}
                data-icon="inline-start"
              >
                <Download />
                Download CRM CSV
              </Button>
              <Button size="lg" onClick={onReset} data-icon="inline-start">
                <RotateCcw />
                Import another
              </Button>
            </div>
          </div>

          <TabsContent value="imported" className="mt-4">
            <ImportedTable records={records} />
          </TabsContent>
          <TabsContent value="skipped" className="mt-4">
            {skippedCount === 0 ? (
              <EmptyState icon={<Inbox />} title="Nothing was skipped — clean import!" />
            ) : (
              <div className="overflow-hidden rounded-xl border">
                <div className="max-h-[60vh] overflow-auto">
                  {skipped.map((s) => (
                    <SkippedRow key={s.row_index} item={s} />
                  ))}
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
    </div>
  );
}
