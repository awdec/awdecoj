import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { History } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  CHANGELOG_ENTRIES,
  releaseKindLabels,
  type ReleaseKind,
} from "@/features/info/changelog-data";
import { ENTRY_EASE, getEntryInitial, getStaggerDelay } from "@/lib/motion-preferences";
import { APP_VERSION } from "@/lib/app-info";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/changelog")({
  component: ChangelogPage,
});

const FILTER_OPTIONS: readonly { value: "all" | ReleaseKind; label: string }[] = [
  { value: "all", label: "全部版本" },
  { value: "milestone", label: "里程碑" },
  { value: "minor", label: "小版本" },
  { value: "patch", label: "补丁" },
];

const KIND_BADGE_VARIANT: Record<ReleaseKind, "default" | "secondary" | "outline"> = {
  milestone: "default",
  minor: "secondary",
  patch: "outline",
};

function ChangelogPage() {
  const reduceMotion = useReducedMotion();
  const [filter, setFilter] = useState<"all" | ReleaseKind>("all");
  const entries =
    filter === "all"
      ? CHANGELOG_ENTRIES
      : CHANGELOG_ENTRIES.filter((entry) => entry.kind === filter);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-3">
            <motion.span
              initial={getEntryInitial(reduceMotion, { opacity: 0, scale: 0.88 })}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.26, ease: ENTRY_EASE }}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
            >
              <History className="size-5" aria-hidden="true" />
            </motion.span>
            <motion.div
              initial={getEntryInitial(reduceMotion, { opacity: 0, x: -10 })}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.28, delay: reduceMotion ? 0 : 0.04, ease: ENTRY_EASE }}
            >
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">更新日志</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                记录 Modern OJ 从 V0.1 到 V{APP_VERSION} 的版本迭代与核心交付。
              </p>
            </motion.div>
          </div>

          <div
            role="group"
            aria-label="筛选版本类型"
            className="inline-flex flex-wrap gap-1 rounded-lg border border-border/70 bg-card/70 p-1"
          >
            {FILTER_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === option.value
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <motion.div
          aria-hidden="true"
          initial={getEntryInitial(reduceMotion, { scaleX: 0 })}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.42, delay: reduceMotion ? 0 : 0.06, ease: ENTRY_EASE }}
          className="h-px origin-left bg-gradient-to-r from-primary/45 via-border to-transparent"
        />
      </div>

      <ol
        className="relative space-y-4 border-l border-border/70 pl-6 sm:pl-8"
        aria-label="版本时间线"
      >
        {entries.map((entry, index) => (
          <motion.li
            key={entry.version}
            initial={getEntryInitial(reduceMotion, { opacity: 0, y: 12 })}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.28,
              delay: getStaggerDelay(reduceMotion, Math.min(index, 6), 0.04, 0.05),
              ease: ENTRY_EASE,
            }}
            className="relative"
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute top-6 -left-[29px] size-2.5 rounded-full border-2 border-background sm:-left-[37px]",
                entry.current
                  ? "size-3 -left-[30px] bg-primary ring-4 ring-primary/20 sm:-left-[38px]"
                  : entry.kind === "milestone"
                    ? "bg-primary/70"
                    : "bg-muted-foreground/45",
              )}
            />
            <Card className={cn(entry.current && "border-primary/40")}>
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-foreground">
                    {entry.version}
                  </span>
                  {entry.current ? <Badge variant="success">当前基线</Badge> : null}
                  <Badge variant={KIND_BADGE_VARIANT[entry.kind]}>
                    {releaseKindLabels[entry.kind]}
                  </Badge>
                  <time
                    dateTime={entry.date}
                    className="ml-auto font-mono text-xs text-muted-foreground tabular-nums"
                  >
                    {entry.date}
                  </time>
                </div>

                <div>
                  <h2 className="text-base font-semibold tracking-tight sm:text-lg">
                    {entry.title}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {entry.summary}
                  </p>
                </div>

                <ul className="space-y-1.5 text-sm leading-relaxed text-foreground/90">
                  {entry.highlights.map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/65"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
