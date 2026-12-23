import { Suspense, lazy, useMemo, useRef, useState } from "react";
import {
  LoaderCircle,
  Minus,
  NotebookTabs,
  Play,
  Plus,
  RotateCcw,
  Send,
  TriangleAlert,
  WandSparkles,
} from "lucide-react";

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
import {
  judgeModeDescriptions,
  judgeModeLabels,
  languageLabels,
  type JudgeMode,
  type Language,
} from "@/features/submissions/types";
import type { CodeEditorHandle, FormatStatus } from "./code-editor";
import { TemplateDialog } from "./template-dialog";
import { loadTemplates, type CodeTemplate } from "./templates";

// CodeMirror is route-lazy and only fetched when the editor actually mounts.
const CodeEditor = lazy(() => import("./code-editor"));

const MAX_SOURCE_BYTES = 64 * 1024;

export interface EditorPanelProps {
  problem: ProblemDetail;
  userId?: string;
  language: Language;
  onLanguageChange: (language: Language) => void;
  source: string;
  onSourceChange: (source: string) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  draftEnabled?: boolean;
  onDraftEnabledChange?: (enabled: boolean) => void;
  savedAt: number | null;
  saving: boolean;
  storageError: boolean;
  onReset: () => void;
  onRunSamples: () => void;
  runningSamples: boolean;
  customInputTooLarge?: boolean;
  onSubmit: () => void;
  submitting: boolean;
  judgeMode?: JudgeMode;
  onJudgeModeChange?: (mode: JudgeMode) => void;
  onSaveShortcut?: (source: string) => void;
}

export function EditorPanel({
  problem,
  userId = "anon",
  language,
  onLanguageChange,
  source,
  onSourceChange,
  fontSize,
  onFontSizeChange,
  draftEnabled = true,
  onDraftEnabledChange,
  savedAt,
  saving,
  storageError,
  onReset,
  onRunSamples,
  runningSamples,
  customInputTooLarge = false,
  onSubmit,
  submitting,
  judgeMode = "icpc",
  onJudgeModeChange,
  onSaveShortcut,
}: EditorPanelProps) {
  const [resetOpen, setResetOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const initialTemplates = useMemo(() => loadTemplates(userId), [userId]);
  const [templateEdits, setTemplateEdits] = useState<Record<string, CodeTemplate[]>>({});
  const templates = templateEdits[userId] ?? initialTemplates;
  const [formatStatus, setFormatStatus] = useState<FormatStatus>("idle");
  const [formatMessage, setFormatMessage] = useState<string | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const codeEditorRef = useRef<CodeEditorHandle>(null);
  const templateButtonRef = useRef<HTMLButtonElement>(null);

  const sourceBytes = new TextEncoder().encode(source).length;
  const tooLarge = sourceBytes > MAX_SOURCE_BYTES;
  const empty = source.trim().length === 0;
  const formatting = formatStatus === "formatting";

  function handleEditorSourceChange(next: string) {
    if (!formatting) {
      setFormatStatus("idle");
      setFormatMessage(null);
    }
    onSourceChange(next);
  }

  function handleFormatStatusChange(status: FormatStatus, message?: string) {
    setFormatStatus(status);
    setFormatMessage(message ?? null);
  }

  function handleTemplatesChange(next: CodeTemplate[]) {
    setTemplateEdits((current) => ({ ...current, [userId]: next }));
  }

  function handleTemplateRestoreFocus() {
    templateButtonRef.current?.focus();
  }

  return (
    <div className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      <div className="flex flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-[0_18px_48px_-32px_rgb(0_0_0/0.6)] lg:min-h-[20rem] lg:flex-1">
        <div className="flex flex-nowrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-2.5 py-2 sm:px-3">
          <div
            className="inline-flex shrink-0 items-center rounded-lg border border-border/70 bg-background/70 p-0.5"
            role="group"
            aria-label="选择编程语言"
          >
            {(["cpp20", "python3"] as const).map((langOption) => {
              const selected = language === langOption;
              return (
                <button
                  key={langOption}
                  type="button"
                  onClick={() => onLanguageChange(langOption)}
                  aria-pressed={selected}
                  className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors sm:px-2.5 ${
                    selected
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {languageLabels[langOption]}
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={templateButtonRef}
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  onClick={() => setTemplateOpen(true)}
                  disabled={formatting || !editorReady}
                  aria-label="代码模板"
                >
                  <NotebookTabs aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>自定义代码模板</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  onClick={() => void codeEditorRef.current?.formatAndSave()}
                  onPointerEnter={() => codeEditorRef.current?.warmFormatter()}
                  onFocus={() => codeEditorRef.current?.warmFormatter()}
                  disabled={formatting || empty || !editorReady}
                  aria-label="格式化代码"
                  aria-keyshortcuts="Control+S Meta+S"
                >
                  {formatting ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : (
                    <WandSparkles aria-hidden="true" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>格式化并保存（Ctrl/⌘+S）</TooltipContent>
            </Tooltip>

            <span className="mx-0.5 h-4 w-px bg-border/80 sm:mx-1" aria-hidden="true" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  onClick={() => onFontSizeChange(fontSize - 1)}
                  disabled={fontSize <= MIN_FONT_SIZE}
                  aria-label="减小字号"
                >
                  <Minus aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>减小字号</TooltipContent>
            </Tooltip>
            <button
              type="button"
              onClick={() => onFontSizeChange(14)}
              disabled={fontSize === 14}
              title="恢复默认字号 14px"
              aria-label={`当前字号 ${fontSize}px，点击恢复默认 14px`}
              className="w-8 text-center font-mono text-[11px] tabular-nums text-foreground/85 transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:hover:text-foreground/85"
            >
              {fontSize}
            </button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  onClick={() => onFontSizeChange(fontSize + 1)}
                  disabled={fontSize >= MAX_FONT_SIZE}
                  aria-label="增大字号"
                >
                  <Plus aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>增大字号</TooltipContent>
            </Tooltip>

            <span className="mx-0.5 h-4 w-px bg-border/80 sm:mx-1" aria-hidden="true" />

            <Dialog open={resetOpen} onOpenChange={setResetOpen}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-foreground"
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

        {/* 桌面端工作区固定高度，代码区填充剩余空间；极矮视口下由右侧列滚动兜底 */}
        <div className="h-[clamp(220px,34dvh,440px)] bg-editor sm:h-[clamp(260px,38dvh,460px)] lg:h-auto lg:min-h-[8rem] lg:flex-1">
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
              ref={codeEditorRef}
              value={source}
              onChange={handleEditorSourceChange}
              fontSize={fontSize}
              language={language}
              templates={templates}
              ariaLabel={`${problem.title} 的 ${languageLabels[language]} 代码编辑器`}
              onSaveShortcut={onSaveShortcut}
              onFormatStatusChange={handleFormatStatusChange}
              onReadyChange={setEditorReady}
              onSubmitShortcut={() => {
                if (!empty && !tooLarge && !submitting && !formatting) {
                  onSubmit();
                }
              }}
            />
          </Suspense>
        </div>

        <div
          role="group"
          aria-label="编辑器状态"
          className="@container border-t border-border/60 bg-muted/15 px-3.5 py-2 text-[11px] leading-4 text-muted-foreground sm:px-4"
        >
          <div className="grid items-center gap-x-3 gap-y-1 @min-[20rem]:grid-cols-[1fr_auto]">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <div className="w-[12em] shrink-0 tabular-nums">
                {!draftEnabled ? (
                  <span>公用设备模式 · 不保存草稿</span>
                ) : storageError ? (
                  <span className="inline-flex items-center gap-1.5 text-warning">
                    <TriangleAlert className="size-3" aria-hidden="true" />
                    无法保存草稿
                  </span>
                ) : saving ? (
                  <span>正在保存草稿…</span>
                ) : savedAt ? (
                  <span>草稿已保存 {formatTime(savedAt)}</span>
                ) : (
                  <span>草稿自动保存到本机</span>
                )}
              </div>
              {onDraftEnabledChange ? (
                <>
                  <span className="text-border" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={() => onDraftEnabledChange(!draftEnabled)}
                    className="rounded-sm underline decoration-dotted underline-offset-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {draftEnabled ? "关闭保存" : "开启保存"}
                  </button>
                </>
              ) : null}
            </div>
            <span className="w-[19ch] whitespace-nowrap font-mono text-[10px] tabular-nums @min-[20rem]:text-right">
              {sourceBytes.toLocaleString("zh-CN")} /{" "}
              {(MAX_SOURCE_BYTES / 1024).toLocaleString("zh-CN")} KiB
            </span>
          </div>
          {formatStatus !== "idle" ? (
            <p
              role="status"
              aria-live="polite"
              className={`mt-1 text-[11px] ${formatStatus === "error" ? "text-destructive" : "text-muted-foreground"}`}
            >
              {formatting ? "正在格式化…" : formatMessage}
            </p>
          ) : null}
        </div>

        {tooLarge ? (
          <p className="border-t border-destructive/20 bg-destructive/5 px-3.5 py-2 text-xs text-destructive">
            源代码超过 64 KiB 限制，请精简后再提交。
          </p>
        ) : null}

        <div className="sticky bottom-0 z-10 flex flex-col gap-2.5 border-t border-border/60 bg-card px-3.5 py-2.5 sm:px-4 sm:py-3 lg:static">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">赛制</span>
              <div
                role="group"
                aria-label="提交赛制"
                title={judgeModeDescriptions[judgeMode]}
                className="inline-flex rounded-lg border border-border/80 bg-muted/40 p-0.5"
              >
                {(["icpc", "ioi"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={judgeMode === mode}
                    onClick={() => onJudgeModeChange?.(mode)}
                    className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                      judgeMode === mode
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {judgeModeLabels[mode]}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {judgeMode === "ioi" ? "全部测试点均分给分" : "遇错即停 · 只显示状态"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center sm:justify-end">
            <Button
              variant="outline"
              className="h-10 rounded-lg border-border/80 bg-background/70 px-4 shadow-none hover:border-primary/35 hover:bg-primary/5 hover:text-primary"
              onClick={onRunSamples}
              disabled={empty || tooLarge || runningSamples || formatting}
              title={
                tooLarge
                  ? "代码超过 64 KiB 限制"
                  : customInputTooLarge
                    ? "自定义输入超过 4 KiB，点击前往修改"
                    : "使用公开样例或自定义输入自测"
              }
            >
              {runningSamples ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Play aria-hidden="true" />
              )}
              {runningSamples ? "运行中…" : "运行样例"}
            </Button>
            <Button
              className="h-10 rounded-lg px-5 shadow-[0_10px_24px_-14px_var(--primary)] hover:shadow-[0_12px_28px_-12px_var(--primary)]"
              onClick={onSubmit}
              disabled={empty || tooLarge || submitting || formatting}
              title={tooLarge ? "代码超过 64 KiB 限制" : "快捷键 Ctrl/Cmd + Enter"}
              aria-keyshortcuts="Control+Enter Meta+Enter"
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
      </div>

      {templateOpen ? (
        <TemplateDialog
          open
          onOpenChange={setTemplateOpen}
          userId={userId}
          language={language}
          currentSource={source}
          templates={templates}
          onTemplatesChange={handleTemplatesChange}
          onRestoreFocus={handleTemplateRestoreFocus}
        />
      ) : null}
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
