import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type Step = "upload" | "preview" | "import" | "results";

const STEPS: { id: Step; label: string }[] = [
  { id: "upload", label: "Upload" },
  { id: "preview", label: "Preview" },
  { id: "import", label: "Import" },
  { id: "results", label: "Results" },
];

export function Stepper({ current }: { current: Step }) {
  const currentIndex = STEPS.findIndex((s) => s.id === current);

  return (
    <nav aria-label="Progress" className="mx-auto w-full max-w-2xl">
      <ol className="flex items-center">
        {STEPS.map((step, i) => {
          const state =
            i < currentIndex ? "complete" : i === currentIndex ? "current" : "upcoming";
          return (
            <li
              key={step.id}
              className={cn("flex items-center", i < STEPS.length - 1 && "flex-1")}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors",
                    state === "complete" && "border-primary bg-primary text-primary-foreground",
                    state === "current" && "border-primary text-primary",
                    state === "upcoming" && "border-border text-muted-foreground",
                  )}
                >
                  {state === "complete" ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "hidden text-sm font-medium sm:inline",
                    state === "upcoming" ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {step.label}
                </span>
              </div>
              {i < STEPS.length - 1 && (
                <span
                  className={cn(
                    "mx-2 h-px flex-1 transition-colors sm:mx-3",
                    i < currentIndex ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
