import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CheckCircle2, Clock3, CircleDot, MemoryStick } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DifficultyBadge } from "./difficulty-badge";
import type { ProblemSummary } from "./types";

export function ProblemRow({ problem }: { problem: ProblemSummary }) {
  return (
    <Link
      to="/problems/$slug"
      preload={false}
      params={{ slug: problem.slug }}
      className={cn(
        "group flex h-full flex-col justify-center gap-1.5 sm:gap-4 rounded-xl border border-border/70 bg-card/60 px-3 py-2 sm:px-4 transition-all sm:flex-row sm:items-center",
        "hover:border-primary/35 hover:bg-card hover:shadow-[0_0_36px_-18px_var(--primary)]",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      )}
    >
      <div className="flex min-w-0 items-center gap-3 sm:flex-1 sm:gap-4">
        <span
          className={cn(
            "mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-lg border font-mono text-[11px] font-semibold transition-colors",
            problem.userStatus === "SOLVED"
              ? "border-success/35 bg-success/10 text-success"
              : "border-border/70 bg-muted/25 text-muted-foreground group-hover:border-primary/25 group-hover:text-primary",
          )}
        >
          {problem.code}
        </span>
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2">
            <h2
              title={problem.title}
              className="truncate text-sm font-semibold tracking-tight group-hover:text-primary"
            >
              {problem.title}
            </h2>
            <DifficultyBadge difficulty={problem.difficulty} />
            {problem.userStatus === "SOLVED" ? (
              <Badge variant="success" className="gap-1 py-0.5 text-[10px]">
                <CheckCircle2 className="size-3" aria-hidden="true" />
                已通过
              </Badge>
            ) : problem.userStatus === "ATTEMPTED" ? (
              <Badge variant="warning" className="gap-1 py-0.5 text-[10px]">
                <CircleDot className="size-3" aria-hidden="true" />
                尝试中
              </Badge>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {problem.tags.map((tag) => (
              <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-1.5 pl-14 text-[10px] text-muted-foreground sm:border-0 sm:pt-0 sm:pl-0">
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
