import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  Clock3,
  FlaskConical,
  LoaderCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Submission, SubmissionStatus } from "./types";
import { useSubmissionProgress } from "./use-submission-progress";
import { VerdictBadge } from "./verdict-badge";

const statusMeta: Record<
  SubmissionStatus,
  { label: string; variant: "secondary" | "default" | "outline"; icon: typeof Clock3 }
> = {
  PENDING: { label: "排队中", variant: "secondary", icon: Clock3 },
  JUDGING: { label: "判题中", variant: "default", icon: LoaderCircle },
  FINISHED: { label: "已完成", variant: "outline", icon: CheckCircle2 },
};

export function SubmissionResult({
  submission: initial,
  showDetailLink = false,
}: {
  submission: Submission;
  showDetailLink?: boolean;
}) {
  const submission = useSubmissionProgress(initial);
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
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={status.variant} className="gap-1.5">
              <StatusIcon
                className={cn("size-3", submission.status === "JUDGING" && "animate-spin")}
                aria-hidden="true"
              />
              {status.label}
            </Badge>
            {submission.verdict ? <VerdictBadge verdict={submission.verdict} /> : null}
            <Badge variant="outline" className="gap-1.5 border-warning/30 text-warning">
              <FlaskConical className="size-3" aria-hidden="true" />
              Mock 结果
            </Badge>
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">
              {submission.id}
            </span>
          </div>
          <CardTitle className="text-sm font-medium">
            {submission.status === "FINISHED" ? "本次判题已完成" : "正在等待本机 Mock 判题流程完成"}
          </CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            当前为 D1 交互演示：状态与结果由浏览器本地模拟，
            <strong className="font-medium text-foreground">不会编译或运行你的代码</strong>。 D3
            接入 go-judge 后将替换为真实判题结果。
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
