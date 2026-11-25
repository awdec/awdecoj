import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Code2, LoaderCircle, Minus, Plus, RotateCcw, Send, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MAX_FONT_SIZE, MIN_FONT_SIZE } from "@/features/editor/preferences";
import type { ProblemDetail } from "@/features/problems/types";
import { SubmissionCard } from "@/features/submissions/submission-result";

// CodeMirror is route-lazy and only fetched when the editor actually mounts.
const CodeEditor = lazy(() => import("./code-editor"));

const MAX_SOURCE_BYTES = 64 * 1024;

export interface EditorPanelProps {
  problem: ProblemDetail;
  source: string;
  onSourceChange: (source: string) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  savedAt: number | null;
  saving: boolean;
  storageError: boolean;
  onReset: () => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
  submissionId: string | null;
}

export function EditorPanel({
  problem,
  source,
  onSourceChange,
  fontSize,
  onFontSizeChange,
  savedAt,
  saving,
  storageError,
  onReset,
  onSubmit,
  submitting,
  submitError,
  submissionId,
}: EditorPanelProps) {
  const [resetOpen, setResetOpen] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const sourceBytes = new TextEncoder().encode(source).length;
  const tooLarge = sourceBytes > MAX_SOURCE_BYTES;
  const empty = source.trim().length === 0;

  useEffect(() => {
    if (submissionId) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [submissionId]);

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-[0_18px_48px_-32px_rgb(0_0_0/0.6)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/15 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-md border border-primary/20 bg-primary/10 text-primary">
              <Code2 className="size-3.5" aria-hidden="true" />
            </span>
            <span className="text-xs font-medium">C++20</span>
            <Badge variant="outline" className="hidden font-mono text-[10px] sm:inline-flex">
              CodeMirror 6
            </Badge>
          </div>

          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  onClick={() => onFontSizeChange(fontSize - 1)}
                  disabled={fontSize <= MIN_FONT_SIZE}
                  aria-label="减小字号"
                >
                  <Minus aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>减小字号</TooltipContent>
            </Tooltip>
            <span className="w-10 text-center font-mono text-[11px] text-muted-foreground">
              {fontSize}px
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  onClick={() => onFontSizeChange(fontSize + 1)}
                  disabled={fontSize >= MAX_FONT_SIZE}
                  aria-label="增大字号"
                >
                  <Plus aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>增大字号</TooltipContent>
            </Tooltip>

            <span className="mx-1 h-4 w-px bg-border/80" aria-hidden="true" />

            <Dialog open={resetOpen} onOpenChange={setResetOpen}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground"
                      aria-label="重置代码"
                    >
                      <RotateCcw aria-hidden="true" />
                    </Button>
                  </DialogTrigger>
                </TooltipTrigger>
                <TooltipContent>重置为初始代码</TooltipContent>
              </Tooltip>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>重置代码？</DialogTitle>
                  <DialogDescription>
                    当前题目在本机保存的草稿将被清除，并恢复为初始模板。此操作无法撤销。
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">取消</Button>
                  </DialogClose>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      onReset();
                      setResetOpen(false);
                    }}
                  >
                    重置代码
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="h-[400px] bg-editor sm:h-[480px]">
          <Suspense
            fallback={
              <div className="flex h-full flex-col gap-3 p-4" aria-label="编辑器加载中">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="mt-3 h-4 w-3/5" />
                <Skeleton className="h-4 w-2/5" />
              </div>
            }
          >
            <CodeEditor
              value={source}
              onChange={onSourceChange}
              fontSize={fontSize}
              ariaLabel={`${problem.title} 的 C++20 代码编辑器`}
            />
          </Suspense>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-3 py-2.5">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {storageError ? (
              <span className="inline-flex items-center gap-1.5 text-warning">
                <TriangleAlert className="size-3" aria-hidden="true" />
                无法保存草稿
              </span>
            ) : saving ? (
              <span>正在保存草稿…</span>
            ) : savedAt ? (
              <span>草稿已保存 {formatTime(savedAt)}</span>
            ) : (
              <span>草稿自动保存到本机浏览器</span>
            )}
            <span className="text-muted-foreground/40">·</span>
            <span className="font-mono">
              {sourceBytes.toLocaleString("zh-CN")} /{" "}
              {(MAX_SOURCE_BYTES / 1024).toLocaleString("zh-CN")} KiB
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Button
              size="sm"
              onClick={onSubmit}
              disabled={empty || tooLarge || submitting}
              title={tooLarge ? "代码超过 64 KiB 限制" : undefined}
            >
              {submitting ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Send aria-hidden="true" />
              )}
              {submitting ? "提交中…" : "提交代码"}
            </Button>
          </div>
        </div>

        {tooLarge ? (
          <p className="border-t border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            源代码超过 64 KiB 限制，请精简后再提交。
          </p>
        ) : null}
        {submitError ? (
          <p className="border-t border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {submitError}
          </p>
        ) : null}
      </div>

      <div ref={resultRef}>
        {submissionId ? (
          <SubmissionCard submissionId={submissionId} showDetailLink />
        ) : (
          <div className="rounded-xl border border-dashed border-border/70 bg-card/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <TriangleAlert className="size-3.5 text-warning" aria-hidden="true" />
              判题 Worker 尚未接入
            </span>
            <span className="ml-2">
              提交会写入 PostgreSQL 并返回真实 submission ID；任务将在 D3 由 Worker 消费。
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(timestamp);
}
