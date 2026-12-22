import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Check, Clock3, MemoryStick } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DifficultyBadge } from "./difficulty-badge";
import type { ProblemSummary } from "./types";

function AttemptedIcon({ className }: { className?: string }) {
  // 半满进度圆：直观表达“已尝试但尚未通过”的中间态，与未尝试空圆、已通过对勾形成递进。
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 2a6 6 0 0 0 0 12V2Z" fill="currentColor" />
    </svg>
  );
}

function StatusIcon({ status }: { status: ProblemSummary["userStatus"] }) {
  if (status === "SOLVED") {
    return (
      <span
        title="已通过"
        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-success/40 bg-success/12 text-success"
      >
        <Check className="size-3.5 stroke-[2.5]" aria-hidden="true" />
        <span className="sr-only">已通过</span>
      </span>
    );
  }
  if (status === "ATTEMPTED") {
    return (
      <span
        title="尝试中"
        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-warning/40 bg-warning/12 text-warning"
      >
        <AttemptedIcon className="size-3.5" />
        <span className="sr-only">尝试中</span>
      </span>
    );
  }
  return (
    <span
      title="未尝试"
      className="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed border-border/80 bg-muted/15 transition-colors group-hover:border-primary/40"
    >
      <span className="sr-only">未尝试</span>
    </span>
  );
}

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
      <div className="flex min-w-0 items-center gap-3 sm:flex-1 sm:gap-3.5">
        <StatusIcon status={problem.userStatus} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <Badge
              variant="outline"
              title={problem.code}
              className={cn(
                "max-w-28 shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors sm:max-w-44",
                problem.userStatus === "SOLVED"
                  ? "border-success/35 bg-success/10 text-success"
                  : problem.userStatus === "ATTEMPTED"
                    ? "border-warning/35 bg-warning/10 text-warning"
                    : "border-border/75 bg-muted/25 text-muted-foreground group-hover:border-primary/30 group-hover:text-primary",
              )}
            >
              <span className="min-w-0 truncate">{problem.code}</span>
            </Badge>
            <h2
              title={problem.title}
              className="min-w-0 truncate text-sm font-semibold tracking-tight group-hover:text-primary"
            >
              {problem.title}
            </h2>
            <DifficultyBadge difficulty={problem.difficulty} />
          </div>
          {problem.tags.length > 0 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {problem.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-1.5 pl-10 text-[10px] text-muted-foreground sm:border-0 sm:pt-0 sm:pl-0">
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
