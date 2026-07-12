import { Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-5" />
          </span>
          <div className="leading-tight">
            <p className="font-heading text-sm font-semibold tracking-tight">
              GrowEasy
            </p>
            <p className="text-xs text-muted-foreground">AI Lead Importer</p>
          </div>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}
