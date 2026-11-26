import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VerdictBadge } from "@/features/submissions/verdict-badge";
import { listAdminSubmissionAttempts } from "./api";
import type { AttemptTriggerReason, JudgeAttempt } from "./types";

const triggerLabels: Record<AttemptTriggerReason, string> = {
  INITIAL: "首次提交",
  LEASE_RECOVERY: "租约恢复",
  ADMIN_REJUDGE: "管理端重判",
};

export interface AttemptsDrawerProps {
  submissionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Keep polling while the parent submission is still queued or running (before a new attempt row exists). */
  isJudging?: boolean;
}

export function AttemptsDrawer({
  submissionId,
  open,
  onOpenChange,
  isJudging = false,
}: AttemptsDrawerProps) {
  const attemptsQuery = useQuery({
    queryKey: ["admin-submission-attempts", submissionId],
    queryFn: ({ signal }) => listAdminSubmissionAttempts(submissionId ?? "", signal),
    enabled: open && Boolean(submissionId),
    // Poll while judging is active or an attempt is open; a settled history never changes on its own.
    refetchInterval: (query) => {
      if (!open) return false;
      if (isJudging) return 1000;
      const items = query.state.data?.items ?? [];
      return items.length === 0 || items.some((item) => item.finishedAt === null) ? 1000 : false;
    },
  });

  const attempts = attemptsQuery.data?.items ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border/60 bg-muted/10 px-5 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-sm">
            <History className="size-4 text-primary" aria-hidden="true" />
            历次评测留痕（{attempts.length}）
          </DialogTitle>
          <DialogDescription className="font-mono text-[11px]">
            {submissionId ?? ""}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {attemptsQuery.isPending ? (
            <p className="text-sm text-muted-foreground">正在加载评测历史…</p>
          ) : attemptsQuery.isError ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {attemptsQuery.error instanceof Error ? attemptsQuery.error.message : "加载失败"}
            </p>
          ) : attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无历史评测尝试记录。</p>
          ) : (
            attempts.map((attempt, index) => (
              <AttemptCard
                key={attempt.id}
                attempt={attempt}
                previous={attempts[index + 1] ?? null}
              />
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AttemptCard({
  attempt,
  previous,
}: {
  attempt: JudgeAttempt;
  previous: JudgeAttempt | null;
}) {
  const changedVerdict = previous && previous.verdict !== attempt.verdict;

  return (
    <div className="space-y-3 rounded-lg border border-border/70 bg-card/60 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="font-mono">
          #{attempt.attemptNo}
        </Badge>
        <Badge variant="secondary">
          {triggerLabels[attempt.triggerReason] ?? attempt.triggerReason}
        </Badge>
        {attempt.verdict ? (
          <VerdictBadge verdict={attempt.verdict} />
        ) : (
          // Closed without a verdict means the run was cancelled, not that it is still in progress.
          <Badge variant="outline">{attempt.finishedAt === null ? "未完成" : "已中止"}</Badge>
        )}
        {attempt.checkerType === "float_eps" ? (
          <Badge variant="outline" className="font-mono text-[10px]">
            float_eps {attempt.checkerConfig.absEps}/{attempt.checkerConfig.relEps}
          </Badge>
        ) : null}
        {changedVerdict ? (
          <Badge variant="warning" className="text-[10px]">
            结论变化：{previous?.verdict ?? "—"} → {attempt.verdict ?? "—"}
          </Badge>
        ) : null}
        <span className="ml-auto font-mono text-xs text-muted-foreground">
          通过 {attempt.passedCount}/{attempt.totalCount}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-4">
        <div>
          耗时：
          <span className="font-mono text-foreground">
            {attempt.timeMs === null ? "—" : `${attempt.timeMs} ms`}
          </span>
        </div>
        <div>
          内存：
          <span className="font-mono text-foreground">
            {attempt.memoryKb === null ? "—" : `${attempt.memoryKb} KiB`}
          </span>
        </div>
        <div>
          Worker：
          <span className="font-mono text-foreground">{attempt.workerId || "—"}</span>
        </div>
        <div>
          沙箱：
          <span className="font-mono text-foreground">{attempt.judgeEnvVersion || "—"}</span>
        </div>
      </div>

      {attempt.testResults.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border/60 text-muted-foreground">
                <th className="py-1 pr-3">点位</th>
                <th className="py-1 pr-3">本次</th>
                {previous ? <th className="py-1 pr-3">上一次</th> : null}
                <th className="py-1 pr-3">耗时</th>
                <th className="py-1">内存</th>
              </tr>
            </thead>
            <tbody>
              {attempt.testResults.map((tr) => {
                const prevCase = previous?.testResults.find((p) => p.ordinal === tr.ordinal);
                const diff = prevCase && prevCase.verdict !== tr.verdict;
                return (
                  <tr key={tr.ordinal} className="border-b border-border/40">
                    <td className="py-1 pr-3 font-mono">
                      #{tr.ordinal} {tr.isSample ? "(样例)" : ""}
                    </td>
                    <td className="py-1 pr-3 font-mono font-medium">{tr.verdict}</td>
                    {previous ? (
                      <td className="py-1 pr-3 font-mono text-muted-foreground">
                        {prevCase ? prevCase.verdict : "—"}
                        {diff ? " *" : ""}
                      </td>
                    ) : null}
                    <td className="py-1 pr-3 font-mono">{tr.timeMs} ms</td>
                    <td className="py-1 font-mono">{tr.memoryKb} KiB</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
