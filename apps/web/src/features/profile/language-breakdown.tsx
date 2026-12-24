import { Code2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Language } from "@/features/submissions/types";
import { ENTRY_EASE, getEntryInitial, getStaggerDelay } from "@/lib/motion-preferences";
import { getLanguageBreakdown } from "./profile-utils";

export function LanguageBreakdown({
  languageStats,
}: {
  languageStats: readonly { language: Language; count: number }[];
}) {
  const reduceMotion = useReducedMotion();
  const items = getLanguageBreakdown(languageStats);
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 p-5 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Code2 className="size-4 text-primary" aria-hidden="true" />
          语言分布
        </CardTitle>
        {total > 0 ? <span className="text-xs text-muted-foreground">{total} 次</span> : null}
      </CardHeader>
      <CardContent className="p-5 pt-0">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无提交记录</p>
        ) : (
          <ul className="space-y-3.5">
            {items.map((item, index) => {
              const barColorClass = index === 0 ? "bg-primary" : "bg-primary/55";
              return (
                <li key={item.language}>
                  <div className="mb-1.5 flex items-baseline justify-between text-sm">
                    <span className="font-medium">{item.label}</span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {item.count} 次 · {item.percent}%
                    </span>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={`${item.label} 提交占比`}
                    aria-valuenow={item.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <motion.div
                      initial={getEntryInitial(reduceMotion, { scaleX: 0 })}
                      animate={{ scaleX: 1 }}
                      transition={{
                        duration: 0.42,
                        delay: getStaggerDelay(reduceMotion, index, 0.05, 0.24),
                        ease: ENTRY_EASE,
                      }}
                      className={`h-full origin-left rounded-full ${barColorClass}`}
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
