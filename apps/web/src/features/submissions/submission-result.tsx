import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  Clock3,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatScore } from "./format-score";
import { JudgeModeBadge } from "./judge-mode-badge";
import { useSubmissionQuery } from "./queries";
import { TestCasePanel } from "./test-case-panel";
import {
  judgeModeDescriptions,
  languageLabels,
  type Submission,
  type SubmissionStatus,
} from "./types";
import { VerdictBadge } from "./verdict-badge";

const statusMeta: Record<
  SubmissionStatus,
  { label: string; variant: "secondary" | "default" | "outline"; icon: typeof Clock3 }
> = {
  PENDING: { label: "排队中", variant: "secondary", icon: Clock3 },
  COMPILING: { label: "编译中", variant: "default", icon: LoaderCircle },
  RUNNING: { label: "运行中", variant: "default", icon: LoaderCircle },
  JUDGING: { label: "判题中", variant: "default", icon: LoaderCircle },
  FINISHED: { label: "已完成", variant: "outline", icon: CheckCircle2 },
  CANCELLED: { label: "已取消", variant: "secondary", icon: TriangleAlert },
};

function isActiveJudging(status: SubmissionStatus): boolean {
  return status === "COMPILING" || status === "RUNNING" || status === "JUDGING";
}

export function SubmissionDialog({
  submissionId,
  open,
  onOpenChange,
  errorMessage,
}: {
  submissionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  errorMessage: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border/60 bg-muted/10 px-5 py-4 pr-12">
          <DialogTitle className="text-sm">提交判题结果</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {errorMessage ? (
            <p className="m-4 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-xs leading-relaxed text-destructive sm:m-5">
              {errorMessage}
            </p>
          ) : null}
          {submissionId ? (
            <SubmissionCard
              submissionId={submissionId}
              showDetailLink
              className="rounded-none border-0 shadow-none"
            />
          ) : errorMessage ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
              <TriangleAlert className="size-6 text-destructive" aria-hidden="true" />
              <p className="text-sm font-medium">提交未能创建</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                关闭弹窗后可调整代码并重试。
              </p>
            </div>
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
              <LoaderCircle className="size-6 animate-spin text-primary" aria-hidden="true" />
              <p className="text-sm font-medium">正在创建提交</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                源代码正在安全发送至判题队列，请稍候。
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SubmissionCard({
  submissionId,
  showDetailLink = false,
  className,
}: {
  submissionId: string;
  showDetailLink?: boolean;
  className?: string;
}) {
  const query = useSubmissionQuery(submissionId);

  if (query.isPending) {
    return (
      <Card className={className}>
        <CardHeader className="gap-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (query.isError || !query.data) {
    const notFound = query.error instanceof ApiRequestError && query.error.status === 404;
    return (
      <Card className={cn("border-warning/30", className)}>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-warning/12 text-warning">
            <TriangleAlert className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {notFound ? "找不到这条提交" : "暂时无法读取提交状态"}
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              {notFound
                ? "提交仅对创建该提交的账号与管理员可见。"
                : query.error instanceof Error
                  ? query.error.message
                  : "请稍后重试。"}
            </p>
          </div>
          {!notFound ? (
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              <RefreshCw aria-hidden="true" />
              重试
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <SubmissionResult
      submission={query.data}
      showDetailLink={showDetailLink}
      className={className}
    />
  );
}

export function SubmissionResult({
  detailPage = false,
  submission,
  showDetailLink = false,
  className,
}: {
  detailPage?: boolean;
  submission: Submission;
  showDetailLink?: boolean;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const status = statusMeta[submission.status];
  const StatusIcon = status.icon;
  const active = isActiveJudging(submission.status);
  const judgeMode = submission.judgeMode ?? "icpc";
  const isICPC = judgeMode === "icpc";
  const scorePerPoint =
    submission.totalCount > 0 ? Math.round((100 / submission.totalCount) * 100) / 100 : 0;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <Card
        className={cn(
          "overflow-hidden",
          className,
          submission.status === "FINISHED" && submission.verdict === "AC" && "border-success/30",
        )}
      >
        <CardHeader className="gap-3 border-b border-border/60 pb-4">
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <Badge variant={status.variant} className="gap-1.5">
              <StatusIcon className={cn("size-3", active && "animate-spin")} aria-hidden="true" />
              {submission.status === "RUNNING" && submission.totalCount > 0 && !isICPC
                ? `运行中 (${submission.currentCase}/${submission.totalCount})`
                : status.label}
            </Badge>
            {submission.verdict ? <VerdictBadge verdict={submission.verdict} /> : null}
            <JudgeModeBadge mode={judgeMode} />
            <Badge variant="outline" className="font-mono text-[10px]">
              {submission.problem.code}
            </Badge>
            <Badge variant="secondary" className="font-mono text-[10px]">
              {languageLabels[submission.language] ?? submission.language}
            </Badge>
            {!detailPage ? (
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                {submission.id}
              </span>
            ) : null}
          </div>
          {submission.status !== "FINISHED" ? (
            <>
              <CardTitle className="text-sm font-medium">
                {submission.status === "CANCELLED"
                  ? "本次提交已由管理员取消"
                  : submission.status === "COMPILING"
                    ? "正在编译或检查语法"
                    : submission.status === "RUNNING"
                      ? isICPC
                        ? "正在按顺序评测测试点"
                        : `正在运行测试点（${submission.currentCase}/${submission.totalCount}）`
                      : active
                        ? "判题进行中"
                        : "已进入判题队列"}
              </CardTitle>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {submission.status === "PENDING"
                  ? "代码已提交，正在排队等待评测。"
                  : submission.status === "CANCELLED"
                    ? "该任务已移出判题队列；如需重新评测，可由管理员触发单条重判。"
                    : "评测进度会自动更新，无需刷新页面。"}
              </p>
            </>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-5 pt-5">
          <Timeline
            status={submission.status}
            currentCase={submission.currentCase}
            totalCount={submission.totalCount}
            hideCaseProgress={isICPC}
          />

          <div
            className={cn("grid grid-cols-2 gap-3", isICPC ? "sm:grid-cols-3" : "sm:grid-cols-4")}
          >
            <Metric label="评测结果" value={submission.verdict ?? "—"} mono />
            {!isICPC ? (
              <Metric
                label="本次得分"
                value={submission.score === null ? "—" : `${formatScore(submission.score)} 分`}
                mono
              />
            ) : null}
            <Metric
              label="耗时峰值"
              value={submission.timeMs === null ? "—" : `${submission.timeMs} ms`}
              mono
            />
            <Metric
              label="内存峰值"
              value={
                submission.memoryKb === null
                  ? "—"
                  : `${(submission.memoryKb / 1024).toFixed(1)} MiB`
              }
              mono
            />
          </div>

          {submission.compileLog ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">编译输出</p>
              <pre className="max-h-56 overflow-auto rounded-lg border border-border/70 bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {submission.compileLog}
              </pre>
            </div>
          ) : null}

          {isICPC ? (
            <p className="rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
              {judgeModeDescriptions.icpc}
            </p>
          ) : (
            <div className="space-y-3">
              {submission.status === "FINISHED" && submission.passedCount !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    通过测试点{" "}
                    <strong className="font-mono text-foreground">
                      {submission.passedCount}/{submission.totalCount}
                    </strong>
                  </span>
                  {submission.totalCount > 0 ? (
                    <span>单点分值 {formatScore(scorePerPoint)} 分</span>
                  ) : null}
                </div>
              ) : null}
              <TestCasePanel results={submission.testResults} scorePerPoint={scorePerPoint} />
            </div>
          )}

          {showDetailLink ? (
            <Link
              to="/submissions/$id"
              params={{ id: submission.id }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              查看提交详情
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function Timeline({
  status,
  currentCase,
  totalCount,
  hideCaseProgress = false,
}: {
  status: SubmissionStatus;
  currentCase: number;
  totalCount: number;
  hideCaseProgress?: boolean;
}) {
  const isCancelled = status === "CANCELLED";
  // A cancelled run has no meaningful stage: every step stays neutral and the last one explains why.
  const steps = [
    { key: "QUEUED", label: "已排队", hint: "等待评测" },
    { key: "COMPILING", label: "编译检查", hint: "检查代码" },
    {
      key: "RUNNING",
      label: "运行测试",
      hint:
        status === "RUNNING" && totalCount > 0
          ? hideCaseProgress
            ? "顺序评测"
            : `第 ${currentCase}/${totalCount} 点`
          : "逐点核验",
    },
    isCancelled
      ? { key: "CANCELLED", label: "已取消", hint: "管理员已将任务移出队列" }
      : { key: "FINISHED", label: "已完成", hint: "结果已保存" },
  ];

  const activeStageIndex =
    status === "PENDING"
      ? 0
      : status === "COMPILING"
        ? 1
        : status === "RUNNING" || status === "JUDGING"
          ? 2
          : 3;

  return (
    <ol className="grid gap-2 sm:grid-cols-4">
      {steps.map((step, index) => {
        const isFinished = status === "FINISHED";
        const done =
          !isCancelled && (index < activeStageIndex || (isFinished && index === activeStageIndex));
        const active = !isCancelled && index === activeStageIndex && !isFinished;
        return (
          <li
            key={step.key}
            className={cn(
              "rounded-lg border px-3 py-2.5",
              active && "border-primary/35 bg-primary/5",
              done && "border-success/25 bg-success/5",
              !done && !active && "border-border/70 bg-muted/15",
              isCancelled && index === activeStageIndex && "border-destructive/35 bg-destructive/5",
            )}
          >
            <div className="flex items-center gap-2">
              {done ? (
                <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
              ) : active ? (
                <span className="flex size-3.5 items-center justify-center" aria-hidden="true">
                  <span className="size-2 animate-pulse rounded-full bg-primary" />
                </span>
              ) : (
                <CircleDashed className="size-3.5 text-muted-foreground/50" aria-hidden="true" />
              )}
              <span
                className={cn("text-xs font-medium", !done && !active && "text-muted-foreground")}
              >
                {step.label}
              </span>
            </div>
            <p className="mt-1 pl-5 text-[10px] text-muted-foreground">{step.hint}</p>
          </li>
        );
      })}
    </ol>
  );
}

function Metric({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/15 p-3">
      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className={cn("mt-1 text-sm", mono && "font-mono")}>{value}</p>
    </div>
  );
}
