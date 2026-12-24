import { Link } from "@tanstack/react-router";
import { Target } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { difficultyLabels, type Difficulty } from "@/features/problems/types";
import { ENTRY_EASE, getEntryInitial, getStaggerDelay } from "@/lib/motion-preferences";

interface SolvedOverviewStats {
  solvedProblems: number;
  solvedByDifficulty?: {
    easy: number;
    medium: number;
    hard: number;
  };
}

const difficultyOrder: readonly Difficulty[] = ["easy", "medium", "hard"];

const difficultyBarStyles: Record<Difficulty, { dot: string; bar: string }> = {
  easy: { dot: "bg-success", bar: "bg-success" },
  medium: { dot: "bg-warning", bar: "bg-warning" },
  hard: { dot: "bg-destructive", bar: "bg-destructive" },
};

export function SolvedOverviewCard({
  stats,
  isOwnProfile,
}: {
  stats: SolvedOverviewStats;
  isOwnProfile: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const breakdown = stats.solvedByDifficulty;
  const maxCount = breakdown ? Math.max(breakdown.easy, breakdown.medium, breakdown.hard) : 0;

  return (
    <Card>
      <CardHeader className="p-5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="size-4 text-primary" aria-hidden="true" />
            各难度通过
          </CardTitle>
          <span className="text-xs text-muted-foreground">
            共通过{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {stats.solvedProblems}
            </span>{" "}
            题
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-1">
        {difficultyOrder.map((difficulty, index) => {
          const count = breakdown ? breakdown[difficulty] : undefined;
          const width =
            count !== undefined && maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
          const styles = difficultyBarStyles[difficulty];

          return (
            <div key={difficulty}>
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 font-medium">
                  <span className={`size-2 rounded-full ${styles.dot}`} aria-hidden="true" />
                  {difficultyLabels[difficulty]}
                </span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {count !== undefined ? count : "—"}
                  <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">
                    题
                  </span>
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label={`${difficultyLabels[difficulty]}通过占比`}
                aria-valuenow={count ?? 0}
                aria-valuemin={0}
                aria-valuemax={maxCount || 1}
              >
                {count !== undefined && width > 0 ? (
                  <motion.div
                    initial={getEntryInitial(reduceMotion, { scaleX: 0 })}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: 0.42,
                      delay: getStaggerDelay(reduceMotion, index, 0.05, 0.3),
                      ease: ENTRY_EASE,
                    }}
                    className={`h-full origin-left rounded-full ${styles.bar}`}
                    style={{ width: `${width}%` }}
                  />
                ) : null}
              </div>
            </div>
          );
        })}

        {isOwnProfile ? (
          <div className="pt-1 text-right">
            <Button asChild variant="link" size="sm" className="h-auto px-0 py-0 text-xs">
              <Link to="/problems">去题库刷题 →</Link>
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
