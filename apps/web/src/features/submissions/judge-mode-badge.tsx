import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { judgeModeLabels, type JudgeMode } from "./types";

export function JudgeModeBadge({
  mode,
  className,
}: {
  mode: JudgeMode | undefined;
  className?: string;
}) {
  const safeMode: JudgeMode = mode === "ioi" ? "ioi" : "icpc";
  return (
    <Badge
      variant="outline"
      className={cn(
        "px-1.5 py-0 font-mono text-[10px] font-medium",
        safeMode === "ioi"
          ? "border-primary/35 bg-primary/10 text-primary"
          : "border-border/80 bg-muted/40 text-foreground",
        className,
      )}
    >
      {judgeModeLabels[safeMode]}
    </Badge>
  );
}
