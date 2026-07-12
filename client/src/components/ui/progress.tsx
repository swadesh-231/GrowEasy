import * as React from "react";
import { cn } from "@/lib/utils";

interface ProgressProps extends React.ComponentProps<"div"> {
  /** 0–100. `null`/omitted renders an indeterminate shimmer. */
  value?: number | null;
}

function Progress({ value, className, ...props }: ProgressProps) {
  const isIndeterminate = value == null;
  const pct = isIndeterminate ? 0 : Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={isIndeterminate ? undefined : Math.round(pct)}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
      {...props}
    >
      <div
        className={cn(
          "h-full rounded-full bg-primary transition-[width] duration-500 ease-out",
          isIndeterminate && "w-1/3 animate-[progress-indeterminate_1.2s_ease-in-out_infinite]",
        )}
        style={isIndeterminate ? undefined : { width: `${pct}%` }}
      />
    </div>
  );
}

export { Progress };
