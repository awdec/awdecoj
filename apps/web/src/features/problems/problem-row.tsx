import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Clock3, MemoryStick } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DifficultyBadge } from "./difficulty-badge";
import type { ProblemSummary } from "./types";

export function ProblemRow({ problem }: { problem: ProblemSummary }) {
  return (
    <Link
      to="/problems/$slug"
      params={{ slug: problem.slug }}
      className={cn(
        "group flex flex-col gap-4 rounded-xl border border-border/70 bg-card/60 p-4 transition-all sm:flex-row sm:items-center",
        "hover:border-primary/35 hover:bg-card hover:shadow-[0_0_36px_-18px_var(--primary)]",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <span className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted/25 font-mono text-[11px] font-semibold text-muted-foreground transition-colors group-hover:border-primary/25 group-hover:text-primary">
          {problem.code}
        </span>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight group-hover:text-primary">
              {problem.title}
            </h2>
            <DifficultyBadge difficulty={problem.difficulty} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {problem.tags.map((tag) => (
              <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-3 pl-15 text-[10px] text-muted-foreground sm:border-0 sm:pt-0 sm:pl-0">
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3" aria-hidden="true" />
          {problem.timeLimitMs} ms
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MemoryStick className="size-3" aria-hidden="true" />
          {problem.memoryLimitMb} MiB
        </span>
        <ArrowUpRight
          className="size-4 text-muted-foreground/50 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
