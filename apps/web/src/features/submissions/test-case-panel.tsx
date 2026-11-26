import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Submission } from "./types";
import { VerdictBadge } from "./verdict-badge";

export function TestCasePanel({ results }: { results: Submission["testResults"] }) {
  if (results.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5" aria-label="测试点明细">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          测试点明细（共 {results.length} 个，全部测试点均已运行）
        </p>
        <span className="text-[10px] text-muted-foreground">
          隐藏测试点仅公开状态与资源占用，不下发输入输出
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {results.map((item) => (
          <div
            key={item.ordinal}
            className={cn(
              "flex flex-col justify-between gap-2 rounded-lg border p-2.5",
              item.verdict === "AC"
                ? "border-success/25 bg-success/5"
                : "border-border/70 bg-muted/15",
            )}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-mono text-xs font-medium">#{item.ordinal}</span>
              {item.isSample ? (
                <Badge variant="outline" className="px-1.5 py-0 text-[9px]">
                  公开样例
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center justify-between gap-2">
              <VerdictBadge verdict={item.verdict} showDescription={false} className="py-0.5" />
              <span className="font-mono text-[10px] text-muted-foreground">
                {item.timeMs}ms · {(item.memoryKb / 1024).toFixed(1)}M
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
