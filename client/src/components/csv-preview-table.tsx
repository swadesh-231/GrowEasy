"use client";

import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { VIRTUALIZE_THRESHOLD } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface CsvPreviewTableProps {
  headers: string[];
  rows: Record<string, string>[];
}

const ROW_HEIGHT = 40;

export function CsvPreviewTable({ headers, rows }: CsvPreviewTableProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const virtualize = rows.length > VIRTUALIZE_THRESHOLD;

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual manages its own subscriptions; React Compiler safely skips it.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    enabled: virtualize,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const paddingTop = virtualize && virtualItems.length ? virtualItems[0]!.start : 0;
  const paddingBottom =
    virtualize && virtualItems.length
      ? virtualizer.getTotalSize() - virtualItems[virtualItems.length - 1]!.end
      : 0;

  const renderRow = (row: Record<string, string>, index: number) => (
    <tr
      key={index}
      className={cn(
        "border-b last:border-0",
        index % 2 === 1 ? "bg-muted/30" : "bg-background",
      )}
      style={{ height: ROW_HEIGHT }}
    >
      <td className="sticky left-0 z-10 w-12 bg-inherit px-3 text-xs text-muted-foreground tabular-nums">
        {index + 1}
      </td>
      {headers.map((h) => {
        const value = row[h] ?? "";
        return (
          <td
            key={h}
            className="max-w-[280px] truncate px-3 text-sm"
            title={value}
          >
            {value || <span className="text-muted-foreground/50">—</span>}
          </td>
        );
      })}
    </tr>
  );

  return (
    <div className="overflow-hidden rounded-xl border">
      <div ref={scrollRef} className="max-h-[60vh] overflow-auto">
        <table className="w-full min-w-max border-collapse">
          <thead className="sticky top-0 z-20 bg-background">
            <tr className="border-b">
              <th className="sticky left-0 z-30 w-12 bg-background px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">
                #
              </th>
              {headers.map((h) => (
                <th
                  key={h}
                  className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap"
                  title={h}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {virtualize ? (
              <>
                {paddingTop > 0 && (
                  <tr style={{ height: paddingTop }} aria-hidden />
                )}
                {virtualItems.map((vi) => renderRow(rows[vi.index]!, vi.index))}
                {paddingBottom > 0 && (
                  <tr style={{ height: paddingBottom }} aria-hidden />
                )}
              </>
            ) : (
              rows.map((row, i) => renderRow(row, i))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <span>
          {rows.length.toLocaleString()} rows × {headers.length} columns
        </span>
        {virtualize && <span>Virtualized for performance</span>}
      </div>
    </div>
  );
}
