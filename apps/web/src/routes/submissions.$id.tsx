import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy, FileCode2, Inbox } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { loadMockSubmission } from "@/features/submissions/mock-judge";
import { SubmissionResult } from "@/features/submissions/submission-result";

export const Route = createFileRoute("/submissions/$id")({
  loader: ({ params }) => ({
    submission: loadMockSubmission(params.id),
  }),
  component: SubmissionPage,
});

function SubmissionPage() {
  const { submission } = Route.useLoaderData();
  const { id } = Route.useParams();

  return (
    <div className="animate-rise mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/problems">
            <ArrowLeft aria-hidden="true" />
            返回题库
          </Link>
        </Button>
        {submission ? (
          <Badge variant="outline" className="border-warning/30 text-warning">
            D1 · 本地 Mock 提交
          </Badge>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground break-all uppercase">
          submission / {id}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">提交详情</h1>
        {submission ? (
          <p className="text-sm text-muted-foreground">
            {submission.problemTitle} · {submission.language.toUpperCase()} ·{" "}
            {formatDateTime(submission.createdAt)}
          </p>
        ) : null}
      </div>

      {submission ? (
        <>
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
              <Link to="/problems/$slug" params={{ slug: submission.problemSlug }}>
                <ArrowLeft aria-hidden="true" />
                返回题目
              </Link>
            </Button>
            <p className="text-[10px] text-muted-foreground">
              仅保存在当前浏览器 localStorage，不会上传服务器。
            </p>
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Inbox className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium">找不到这条提交</p>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                D1 的 Mock
                提交仅保存在创建它的浏览器中。请先在题目页提交代码，或检查当前浏览器是否禁用了
                localStorage。
              </p>
            </div>
            <Button variant="outline" size="sm" asChild className="mt-2">
              <Link to="/problems">去题库</Link>
            </Button>
          </CardContent>
        </Card>
      )}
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
