import { useQuery } from "@tanstack/react-query";
import { ListChecks, LoaderCircle, Play, ShieldCheck, Terminal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getSampleRun } from "./api";
import type { SampleRunResponse } from "./types";
import { VerdictBadge } from "./verdict-badge";

const MAX_CUSTOM_INPUT_BYTES = 4 * 1024;

export interface SampleRunnerDialogProps {
  open: boolean;
  onClose: () => void;
  mode: "samples" | "custom";
  onModeChange: (mode: "samples" | "custom") => void;
  customInput: string;
  onCustomInputChange: (value: string) => void;
  onRun: () => void;
  running: boolean;
  errorMessage: string | null;
  latestRun: SampleRunResponse | null;
}

export function SampleRunnerDialog({
  open,
  onClose,
  mode,
  onModeChange,
  customInput,
  onCustomInputChange,
  onRun,
  running,
  errorMessage,
  latestRun,
}: SampleRunnerDialogProps) {
  const needsPoll = Boolean(latestRun && latestRun.status !== "FINISHED");
  const pollQuery = useQuery({
    queryKey: ["sample-run", latestRun?.id],
    queryFn: ({ signal }) => getSampleRun(latestRun?.id ?? "", signal),
    enabled: open && needsPoll && Boolean(latestRun?.id),
    refetchInterval: (query) => (query.state.data?.status === "FINISHED" ? false : 600),
  });

  if (!open) {
    return null;
  }

  const activeResult = pollQuery.data ?? latestRun;
  const customBytes = new TextEncoder().encode(customInput).length;
  const customTooLarge = mode === "custom" && customBytes > MAX_CUSTOM_INPUT_BYTES;
  const busy = running || (activeResult !== null && activeResult.status !== "FINISHED");
  const passedCount = activeResult?.cases.filter((item) => item.verdict === "AC").length ?? 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border/60 bg-muted/10 px-5 py-4 pr-12">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <Terminal className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-sm">在线样例自测</DialogTitle>
                <Badge variant="secondary" className="px-2 text-[10px] font-normal">
                  不计入提交
                </Badge>
              </div>
              <DialogDescription className="text-[11px]">
                验证输出结果，再提交完整判题
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 space-y-5 overflow-y-auto p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="inline-flex rounded-lg border border-border/70 bg-muted/25 p-1"
              role="group"
              aria-label="自测输入方式"
            >
              <button
                type="button"
                onClick={() => onModeChange("samples")}
                aria-pressed={mode === "samples"}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  mode === "samples"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                公开样例
              </button>
              <button
                type="button"
                onClick={() => onModeChange("custom")}
                aria-pressed={mode === "custom"}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  mode === "custom"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                自定义输入
              </button>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <ShieldCheck className="size-3.5 text-success" aria-hidden="true" />
              沙箱隔离 · 独立限流 5 次/分钟
            </span>
          </div>

          {mode === "custom" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="custom-sample-input" className="text-xs font-medium">
                  标准输入 <span className="font-normal text-muted-foreground">stdin</span>
                </label>
                <span
                  className={cn(
                    "rounded-md bg-muted/50 px-2 py-1 font-mono text-[10px] tabular-nums",
                    customTooLarge ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {customBytes.toLocaleString("zh-CN")} / 4 KiB
                </span>
              </div>
              <textarea
                id="custom-sample-input"
                value={customInput}
                onChange={(event) => onCustomInputChange(event.target.value)}
                rows={4}
                placeholder="输入测试数据，每行内容将与程序的标准输入对应…"
                className="min-h-28 w-full resize-y rounded-xl border border-border/70 bg-editor p-3.5 font-mono text-xs leading-relaxed shadow-inner transition-colors placeholder:text-muted-foreground/60 hover:border-border focus:border-primary/40 focus:ring-2 focus:ring-ring/25 focus:outline-none"
              />
              {customTooLarge ? (
                <p className="text-xs text-destructive">
                  自定义输入超过 4 KiB 上限，请精简后再运行。
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-muted/15 px-3.5 py-3">
              <ListChecks className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-medium">运行本题全部公开样例</p>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  自动比对每个样例的实际输出与期望输出，并展示耗时和内存。
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div aria-live="polite">
              {activeResult?.verdict ? (
                <VerdictBadge verdict={activeResult.verdict} />
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  {busy ? "正在等待沙箱返回结果…" : "运行结果将显示在下方"}
                </span>
              )}
            </div>
            <Button
              className="h-9 min-w-36 rounded-lg px-4"
              onClick={onRun}
              disabled={busy || customTooLarge}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Play aria-hidden="true" />
              )}
              {busy
                ? "沙箱运行中…"
                : activeResult
                  ? "重新运行"
                  : mode === "custom"
                    ? "运行自定义输入"
                    : "运行公开样例"}
            </Button>
          </div>

          {errorMessage ? (
            <p className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-xs leading-relaxed text-destructive">
              {errorMessage}
            </p>
          ) : null}

          {activeResult?.compileLog ? (
            <section className="space-y-2 rounded-xl border border-warning/20 bg-warning/5 p-3.5">
              <h4 className="text-xs font-medium text-warning">编译输出</h4>
              <pre className="max-h-44 overflow-auto rounded-lg border border-border/70 bg-editor p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {activeResult.compileLog}
              </pre>
            </section>
          ) : null}

          {activeResult && activeResult.cases.length > 0 ? (
            <section className="space-y-3 border-t border-border/60 pt-4" aria-label="样例运行结果">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-xs font-semibold">运行结果</h4>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {passedCount}/{activeResult.cases.length} 通过
                </span>
              </div>
              <div className="space-y-3">
                {activeResult.cases.map((item) => (
                  <article
                    key={item.ordinal}
                    className="overflow-hidden rounded-xl border border-border/70 bg-background/35"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/15 px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="rounded-md bg-background/60 font-mono text-[10px]"
                        >
                          样例 {item.ordinal}
                        </Badge>
                        <VerdictBadge verdict={item.verdict} showDescription={false} />
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        {item.timeMs} ms · {(item.memoryKb / 1024).toFixed(1)} MiB
                      </span>
                    </div>
                    <div className="grid gap-3 p-3.5 sm:grid-cols-2">
                      <OutputBlock label="输入" value={item.input} />
                      <OutputBlock label="实际输出" value={item.actualOutput} />
                      {item.expectedOutput !== null ? (
                        <div className="sm:col-span-2">
                          <OutputBlock label="期望输出" value={item.expectedOutput} />
                        </div>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function OutputBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[10px] font-medium tracking-wide text-muted-foreground">{label}</p>
      <pre className="max-h-32 min-h-16 overflow-auto rounded-lg border border-border/60 bg-editor p-2.5 font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap">
        {value || "（空）"}
      </pre>
    </div>
  );
}
