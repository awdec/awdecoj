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
import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useSubmissionQuery } from "./queries";
import type { Submission, SubmissionStatus } from "./types";
import { VerdictBadge } from "./verdict-badge";

const statusMeta: Record<
  SubmissionStatus,
  { label: string; variant: "secondary" | "default" | "outline"; icon: typeof Clock3 }
> = {
  PENDING: { label: "排队中", variant: "secondary", icon: Clock3 },
  JUDGING: { label: "判题中", variant: "default", icon: LoaderCircle },
  FINISHED: { label: "已完成", variant: "outline", icon: CheckCircle2 },
};

export function SubmissionCard({
  submissionId,
  showDetailLink = false,
}: {
  submissionId: string;
  showDetailLink?: boolean;
}) {
  const query = useSubmissionQuery(submissionId);

  if (query.isPending) {
    return (
      <Card>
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
      <Card className="border-warning/30">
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
                ? "提交只对创建它的匿名会话可见。如果清除了浏览器 Cookie，将无法再读取。"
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

  return <SubmissionResult submission={query.data} showDetailLink={showDetailLink} />;
}

export function SubmissionResult({
  submission,
  showDetailLink = false,
}: {
  submission: Submission;
  showDetailLink?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const status = statusMeta[submission.status];
  const StatusIcon = status.icon;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <Card
        className={cn(
          "overflow-hidden",
          submission.status === "FINISHED" && submission.verdict === "AC" && "border-success/30",
        )}
      >
        <CardHeader className="gap-3 border-b border-border/60 pb-4">
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <Badge variant={status.variant} className="gap-1.5">
              <StatusIcon
                className={cn("size-3", submission.status === "JUDGING" && "animate-spin")}
                aria-hidden="true"
              />
              {status.label}
            </Badge>
            {submission.verdict ? <VerdictBadge verdict={submission.verdict} /> : null}
            <Badge variant="outline" className="font-mono text-[10px]">
              {submission.problem.code}
            </Badge>
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">
              {submission.id}
            </span>
          </div>
          <CardTitle className="text-sm font-medium">
            {submission.status === "FINISHED"
              ? "本次判题已完成"
              : submission.status === "JUDGING"
                ? "判题进行中"
                : "已进入判题队列"}
          </CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {submission.status === "PENDING"
              ? "提交已持久化到 PostgreSQL。D2 尚未接入 Judge Worker，任务会保持 PENDING，直到 D3 开始消费队列。"
              : submission.status === "JUDGING"
                ? "Worker 正在编译代码并逐个运行测试点。"
                : "结果已写入数据库，刷新页面或稍后重新打开仍可查看。"}
          </p>
        </CardHeader>

        <CardContent className="space-y-5 pt-5">
          <Timeline status={submission.status} />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label="Verdict" value={submission.verdict ?? "—"} mono />
            <Metric
              label="通过测试点"
              value={
                submission.status === "FINISHED"
                  ? `${submission.passedCount}/${submission.totalCount}`
                  : `—/${submission.totalCount}`
              }
              mono
            />
            <Metric
              label="耗时"
              value={submission.timeMs === null ? "—" : `${submission.timeMs} ms`}
              mono
            />
            <Metric
              label="内存"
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

function Timeline({ status }: { status: SubmissionStatus }) {
  const steps: { key: SubmissionStatus; label: string; hint: string }[] = [
    { key: "PENDING", label: "已提交", hint: "任务进入队列" },
    { key: "JUDGING", label: "判题中", hint: "编译与运行" },
    { key: "FINISHED", label: "已完成", hint: "结果已生成" },
  ];
  const currentIndex = steps.findIndex((step) => step.key === status);

  return (
    <ol className="grid gap-2 sm:grid-cols-3">
      {steps.map((step, index) => {
        const done = index < currentIndex || (status === "FINISHED" && index === currentIndex);
        const active = index === currentIndex && status !== "FINISHED";
        return (
          <li
            key={step.key}
            className={cn(
              "rounded-lg border px-3 py-2.5",
              active && "border-primary/35 bg-primary/5",
              done && "border-success/25 bg-success/5",
              !done && !active && "border-border/70 bg-muted/15",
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
