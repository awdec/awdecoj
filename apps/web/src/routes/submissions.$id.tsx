import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  FileCode2,
  History,
  Inbox,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cancelAdminSubmission, rejudgeAdminSubmission } from "@/features/admin-problems/api";
import { AttemptsDrawer } from "@/features/admin-problems/attempts-drawer";
import { useAuth } from "@/features/auth/use-auth";
import { isTerminalSubmissionStatus, useSubmissionQuery } from "@/features/submissions/queries";
import { SubmissionResult } from "@/features/submissions/submission-result";
import { ApiRequestError } from "@/lib/api";

export const Route = createFileRoute("/submissions/$id")({
  component: SubmissionPage,
});

function SubmissionPage() {
  const { id } = Route.useParams();
  const { canManageProblems } = useAuth();
  const queryClient = useQueryClient();
  const query = useSubmissionQuery(id);
  const [attemptsOpen, setAttemptsOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  const rejudgeMutation = useMutation({
    mutationFn: () => rejudgeAdminSubmission(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["submission", id] });
      await queryClient.invalidateQueries({ queryKey: ["admin-submission-attempts", id] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelAdminSubmission(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["submission", id] });
    },
  });

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-3xl space-y-6" aria-label="提交加载中">
        <Skeleton className="h-8 w-28" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-72" />
          <Skeleton className="h-9 w-48" />
        </div>
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const notFound = query.error instanceof ApiRequestError && query.error.status === 404;

  if (query.isError || !query.data) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/problems">
            <ArrowLeft aria-hidden="true" />
            返回题库
          </Link>
        </Button>
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              {notFound ? (
                <Inbox className="size-5" aria-hidden="true" />
              ) : (
                <TriangleAlert className="size-5 text-warning" aria-hidden="true" />
              )}
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium">
                {notFound ? "找不到这条提交" : "暂时无法读取提交"}
              </p>
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                {notFound
                  ? "提交仅对创建该提交的账号与管理员可见。"
                  : query.error instanceof Error
                    ? query.error.message
                    : "请稍后重试。"}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link to="/problems">去题库</Link>
              </Button>
              {!notFound ? (
                <Button size="sm" onClick={() => void query.refetch()}>
                  <RefreshCw aria-hidden="true" />
                  重试
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const submission = query.data;

  return (
    <div className="animate-rise mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/problems">
            <ArrowLeft aria-hidden="true" />
            返回题库
          </Link>
        </Button>
        <Badge variant="outline" className="border-primary/30 text-primary">
          V0.2 · go-judge 真实判题
        </Badge>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground break-all uppercase">
            submission / {submission.id}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">提交详情</h1>
          <p className="text-sm text-muted-foreground">
            {submission.problem.title} · {submission.language.toUpperCase()} ·{" "}
            {formatDateTime(submission.createdAt)}
          </p>
        </div>

        {canManageProblems ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAttemptsOpen(true)}>
              <History className="size-3.5" aria-hidden="true" />
              历次评测
            </Button>
            {submission.status !== "FINISHED" && submission.status !== "CANCELLED" ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={cancelMutation.isPending}
                onClick={() => setConfirmCancelOpen(true)}
              >
                <Ban className="size-3.5" aria-hidden="true" />
                取消任务
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={rejudgeMutation.isPending}
              onClick={() => rejudgeMutation.mutate()}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {rejudgeMutation.isPending ? "重判中…" : "触发重判"}
            </Button>
          </div>
        ) : null}
      </div>

      {rejudgeMutation.error instanceof Error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {rejudgeMutation.error.message}
        </p>
      ) : null}
      {cancelMutation.error instanceof Error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {cancelMutation.error.message}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmCancelOpen}
        onOpenChange={setConfirmCancelOpen}
        title="确认取消该提交？"
        description={`提交 ${submission.id} 将被移出判题队列并标记为已取消；如需再次评测只能手动触发重判。`}
        confirmLabel="取消任务"
        destructive
        pending={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate()}
      />

      <AttemptsDrawer
        submissionId={submission.id}
        open={attemptsOpen}
        onOpenChange={setAttemptsOpen}
        isJudging={rejudgeMutation.isPending || !isTerminalSubmissionStatus(submission.status)}
      />

      <SubmissionResult submission={submission} />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 border-b border-border/60 py-4">
          <div className="flex items-center gap-2">
            <FileCode2 className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="text-sm">提交源码</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono text-[10px]">
              {submission.language}
            </Badge>
            <CopyButton value={submission.sourceCode} />
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <pre className="max-h-[520px] overflow-auto rounded-lg border border-border/70 bg-editor p-4 font-mono text-xs leading-relaxed">
            {submission.sourceCode}
          </pre>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link to="/problems/$slug" params={{ slug: submission.problem.slug }}>
            <ArrowLeft aria-hidden="true" />
            返回题目
          </Link>
        </Button>
        <p className="text-[10px] text-muted-foreground">
          仅创建者与管理员可读取；源码保存在服务端，隐藏测试点不会下发。
        </p>
      </div>
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access may be unavailable.
    }
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground"
          onClick={copy}
          aria-label="复制源码"
        >
          {copied ? (
            <Check className="size-3.5 text-success" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{copied ? "已复制" : "复制源码"}</TooltipContent>
    </Tooltip>
  );
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}
