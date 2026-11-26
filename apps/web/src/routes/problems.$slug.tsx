import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Clock3,
  FileText,
  GripVertical,
  History,
  MemoryStick,
  RefreshCw,
  SearchX,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EditorPanel } from "@/features/editor/editor-panel";
import { clearDraft, loadDraft, saveDraft } from "@/features/editor/draft";
import {
  DEFAULT_SPLIT_RATIO,
  clampFontSize,
  clampSplitRatio,
  loadDraftPersistenceEnabled,
  loadFontSize,
  loadPreferredLanguage,
  loadSplitRatio,
  saveDraftPersistenceEnabled,
  saveFontSize,
  savePreferredLanguage,
  saveSplitRatio,
} from "@/features/editor/preferences";
import { getProblem } from "@/features/problems/api";
import { DifficultyBadge } from "@/features/problems/difficulty-badge";
import { ProblemStatement } from "@/features/problems/problem-statement";
import { SampleBlock } from "@/features/problems/sample-block";
import { getStarterCode } from "@/features/problems/starter";
import type { ProblemDetail } from "@/features/problems/types";
import { createSampleRun, createSubmission } from "@/features/submissions/api";
import { ProblemSubmissionsPanel } from "@/features/submissions/problem-submissions-panel";
import { isTerminalSubmissionStatus, useSubmissionQuery } from "@/features/submissions/queries";
import { SampleRunnerDialog } from "@/features/submissions/sample-runner-dialog";
import { SubmissionDialog } from "@/features/submissions/submission-result";
import type { Language, SampleRunResponse } from "@/features/submissions/types";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/features/auth/use-auth";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problems/$slug")({
  component: ProblemPage,
});

function ProblemPage() {
  const { slug } = Route.useParams();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const query = useQuery({
    queryKey: ["problem", slug],
    queryFn: ({ signal }) => getProblem(slug, signal),
    retry: 1,
    staleTime: 60_000,
  });

  if (query.isPending) {
    return <ProblemSkeleton />;
  }

  if (query.isError || !query.data) {
    const notFound = query.error instanceof ApiRequestError && query.error.status === 404;
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-lg flex-col items-center justify-center gap-4 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <SearchX className="size-5" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">
            {notFound ? "题目不存在" : "暂时无法加载题目"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {notFound
              ? "该 slug 没有对应的已发布题目。"
              : query.error instanceof Error
                ? query.error.message
                : "请稍后重试。"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/problems">
              <ArrowLeft aria-hidden="true" />
              返回题库
            </Link>
          </Button>
          {!notFound ? (
            <Button size="sm" onClick={() => void query.refetch()}>
              <RefreshCw aria-hidden="true" />
              重试
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <ProblemWorkspace key={`${query.data.id}:${userId}`} problem={query.data} userId={userId} />
  );
}

function ProblemWorkspace({ problem, userId }: { problem: ProblemDetail; userId: string }) {
  const queryClient = useQueryClient();
  const [draftEnabled, setDraftEnabled] = useState(() => loadDraftPersistenceEnabled());
  const [language, setLanguage] = useState<Language>(() => loadPreferredLanguage());
  const [initialDraft] = useState(() =>
    draftEnabled ? loadDraft(userId, problem.slug, undefined, language) : null,
  );
  const [source, setSource] = useState(initialDraft?.source ?? getStarterCode(language));
  const [savedAt, setSavedAt] = useState<number | null>(initialDraft?.updatedAt ?? null);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [fontSize, setFontSize] = useState(() => loadFontSize());
  const [splitRatio, setSplitRatio] = useState(() => loadSplitRatio());
  const [leftTab, setLeftTab] = useState<"statement" | "history">("statement");
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [submissionOpen, setSubmissionOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"statement" | "code">("statement");
  const [sampleOpen, setSampleOpen] = useState(false);
  const [sampleMode, setSampleMode] = useState<"samples" | "custom">("samples");
  const [customInput, setCustomInput] = useState(problem.samples[0]?.input ?? "");
  const [latestSampleRun, setLatestSampleRun] = useState<SampleRunResponse | null>(null);

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef(source);
  const languageRef = useRef(language);
  const draftEnabledRef = useRef(draftEnabled);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const activeSubmissionQuery = useSubmissionQuery(submissionId);

  const createSubmissionMutation = useMutation({
    mutationFn: () => createSubmission({ problemId: problem.id, language, sourceCode: source }),
    onSuccess: (response) => {
      setSubmissionId(response.submissionId);
      setMobileView("code");
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["problems"] });
    },
  });

  const sampleRunMutation = useMutation({
    mutationFn: () =>
      createSampleRun(problem.slug, {
        language,
        sourceCode: source,
        customInput: sampleMode === "custom" ? customInput : null,
      }),
    onSuccess: (response) => {
      setLatestSampleRun(response);
    },
  });

  useEffect(() => {
    if (isTerminalSubmissionStatus(activeSubmissionQuery.data?.status)) {
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["problems"] });
    }
  }, [activeSubmissionQuery.data?.status, queryClient]);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    draftEnabledRef.current = draftEnabled;
  }, [draftEnabled]);

  useEffect(() => {
    document.title = `${problem.code} · ${problem.title} — Modern OJ`;
    return () => {
      document.title = "Modern OJ";
    };
  }, [problem]);

  useEffect(() => {
    if (!draftEnabled) {
      return;
    }
    const timer = window.setTimeout(() => {
      const draft = saveDraft(userId, problem.slug, source, undefined, Date.now(), language);
      if (draft) {
        setSavedAt(draft.updatedAt);
        setStorageError(false);
      } else {
        setStorageError(true);
      }
      setSaving(false);
    }, 350);

    return () => {
      window.clearTimeout(timer);
      setSaving(false);
    };
  }, [userId, problem.slug, language, source, draftEnabled]);

  useEffect(() => {
    const currentSlug = problem.slug;
    const currentUserId = userId;
    return () => {
      if (draftEnabledRef.current) {
        saveDraft(
          currentUserId,
          currentSlug,
          sourceRef.current,
          undefined,
          Date.now(),
          languageRef.current,
        );
      }
    };
  }, [userId, problem.slug]);

  function handleLanguageChange(nextLanguage: Language) {
    if (nextLanguage === language) {
      return;
    }
    if (draftEnabled) {
      saveDraft(userId, problem.slug, source, undefined, Date.now(), language);
    }
    savePreferredLanguage(nextLanguage);
    const nextDraft = draftEnabled
      ? loadDraft(userId, problem.slug, undefined, nextLanguage)
      : null;
    setLanguage(nextLanguage);
    setSource(nextDraft?.source ?? getStarterCode(nextLanguage));
    setSavedAt(nextDraft?.updatedAt ?? null);
    setSaving(false);
    if (createSubmissionMutation.isError) {
      createSubmissionMutation.reset();
    }
  }

  function handleRestoreFromHistory(restoredLang: Language, restoredSource: string) {
    setLanguage(restoredLang);
    savePreferredLanguage(restoredLang);
    setSource(restoredSource);
    if (draftEnabled) {
      const saved = saveDraft(
        userId,
        problem.slug,
        restoredSource,
        undefined,
        Date.now(),
        restoredLang,
      );
      setSavedAt(saved?.updatedAt ?? null);
    }
    setMobileView("code");
  }

  function handleDraftEnabledChange(enabled: boolean) {
    setDraftEnabled(enabled);
    saveDraftPersistenceEnabled(enabled);
    if (!enabled) {
      clearDraft(userId, problem.slug, undefined, "cpp20");
      clearDraft(userId, problem.slug, undefined, "python3");
      setSavedAt(null);
      setSaving(false);
      setStorageError(false);
    } else {
      const saved = saveDraft(userId, problem.slug, source, undefined, Date.now(), language);
      setSavedAt(saved?.updatedAt ?? null);
      setStorageError(saved === null);
    }
  }

  function handleSourceChange(next: string) {
    setSource(next);
    if (draftEnabled) {
      setSaving(true);
    }
    if (createSubmissionMutation.isError) {
      createSubmissionMutation.reset();
    }
  }

  function handleFontSizeChange(value: number) {
    const next = clampFontSize(value);
    setFontSize(next);
    saveFontSize(next);
  }

  function handleReset() {
    clearDraft(userId, problem.slug, undefined, language);
    const starter = getStarterCode(language);
    const draft = draftEnabled
      ? saveDraft(userId, problem.slug, starter, undefined, Date.now(), language)
      : null;
    setSource(starter);
    setSavedAt(draft?.updatedAt ?? null);
    setStorageError(draftEnabled && draft === null);
    setSaving(false);
  }

  function handleSubmit() {
    if (createSubmissionMutation.isPending) {
      return;
    }
    setSampleOpen(false);
    setSubmissionId(null);
    setSubmissionOpen(true);
    createSubmissionMutation.mutate();
  }

  function handleTriggerSampleRun() {
    setSubmissionOpen(false);
    setSampleOpen(true);
    if (!sampleRunMutation.isPending && source.trim().length > 0) {
      sampleRunMutation.mutate();
    }
  }

  function startSplitDrag(event: React.PointerEvent<HTMLDivElement>) {
    const container = splitContainerRef.current;
    if (!container) {
      return;
    }
    event.preventDefault();
    const rect = container.getBoundingClientRect();

    function onMove(moveEvent: PointerEvent) {
      if (rect.width <= 0) {
        return;
      }
      const nextRatio = clampSplitRatio(((moveEvent.clientX - rect.left) / rect.width) * 100);
      setSplitRatio(nextRatio);
      saveSplitRatio(nextRatio);
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function updateSplitByDelta(delta: number) {
    const next = clampSplitRatio(splitRatio + delta);
    setSplitRatio(next);
    saveSplitRatio(next);
  }

  function resetSplitRatio() {
    setSplitRatio(DEFAULT_SPLIT_RATIO);
    saveSplitRatio(DEFAULT_SPLIT_RATIO);
  }

  const showStatement = isDesktop || mobileView === "statement";
  const showCode = isDesktop || mobileView === "code";
  const submitError =
    createSubmissionMutation.error instanceof Error ? createSubmissionMutation.error.message : null;
  const sampleError =
    sampleRunMutation.error instanceof Error ? sampleRunMutation.error.message : null;

  const desktopGridStyle: CSSProperties | undefined = isDesktop
    ? { gridTemplateColumns: `minmax(0, ${splitRatio}fr) 12px minmax(0, ${100 - splitRatio}fr)` }
    : undefined;

  return (
    <div className="animate-rise space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/problems">
            <ArrowLeft aria-hidden="true" />
            返回题库
          </Link>
        </Button>
        <Badge variant="outline" className="border-primary/25 text-primary">
          V0.2 · C++20 / Python 3 沙箱判题
        </Badge>
      </div>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-[10px]">
              {problem.code}
            </Badge>
            <DifficultyBadge difficulty={problem.difficulty} />
            <span className="text-[10px] text-muted-foreground">
              {problem.samples.length} 个公开样例
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            {problem.title}
          </h1>
          <div className="flex flex-wrap items-center gap-1.5">
            {problem.tags.map((tag) => (
              <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
                {tag}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Limit icon={Clock3} label="时间限制" value={`${problem.timeLimitMs} ms`} />
          <Limit icon={MemoryStick} label="内存限制" value={`${problem.memoryLimitMb} MiB`} />
          <Button
            size="sm"
            className={cn("lg:hidden", mobileView === "code" && "hidden")}
            onClick={() => setMobileView("code")}
          >
            开始编码
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="lg:hidden">
        <Tabs
          value={mobileView}
          onValueChange={(value) => setMobileView(value as "statement" | "code")}
        >
          <TabsList>
            <TabsTrigger value="statement">
              <FileText className="size-3.5" aria-hidden="true" />
              题面与样例
            </TabsTrigger>
            <TabsTrigger value="code">
              <span className="font-mono text-[11px]" aria-hidden="true">
                &lt;/&gt;
              </span>
              代码与提交
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div
        ref={splitContainerRef}
        className={cn("grid items-start", !isDesktop && "gap-5")}
        style={desktopGridStyle}
      >
        {showStatement ? (
          <section className="min-w-0" aria-label="题面">
            <Card className="overflow-hidden">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 border-b border-border/60 py-3">
                <div className="inline-flex items-center gap-1 rounded-lg bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => setLeftTab("statement")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      leftTab === "statement"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <FileText className="size-3.5 text-primary" aria-hidden="true" />
                    <h2 className="text-xs font-semibold">题面</h2>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab("history")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      leftTab === "history"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <History className="size-3.5 text-primary" aria-hidden="true" />
                    我的提交
                  </button>
                </div>
                <span className="text-[10px] text-muted-foreground">
                  {leftTab === "statement" ? "Markdown · KaTeX 公式" : "当前会话历史"}
                </span>
              </CardHeader>

              <CardContent className="space-y-8 pt-6">
                {leftTab === "statement" ? (
                  <>
                    <ProblemStatement markdown={problem.statementMd} />

                    <div className="space-y-5 border-t border-border/60 pt-6">
                      <h2 className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                        样例
                      </h2>
                      {problem.samples.map((sample, index) => (
                        <SampleBlock key={index} sample={sample} index={index} />
                      ))}
                    </div>
                  </>
                ) : (
                  <ProblemSubmissionsPanel
                    problemSlug={problem.slug}
                    onRestoreCode={handleRestoreFromHistory}
                  />
                )}
              </CardContent>
            </Card>
          </section>
        ) : null}

        {isDesktop ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="调整左右分栏宽度（双击恢复等宽）"
            aria-valuenow={Math.round(splitRatio)}
            aria-valuemin={32}
            aria-valuemax={68}
            tabIndex={0}
            onPointerDown={startSplitDrag}
            onDoubleClick={resetSplitRatio}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                updateSplitByDelta(-2);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                updateSplitByDelta(2);
              } else if (event.key === "Home") {
                event.preventDefault();
                resetSplitRatio();
              }
            }}
            className="group flex h-full min-h-[480px] cursor-col-resize items-center justify-center rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex h-16 w-1.5 items-center justify-center rounded-full bg-border/60 transition-colors group-hover:bg-primary/60">
              <GripVertical className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
            </span>
          </div>
        ) : null}

        {showCode ? (
          <section className="min-w-0" aria-label="代码与提交">
            <EditorPanel
              problem={problem}
              language={language}
              onLanguageChange={handleLanguageChange}
              source={source}
              onSourceChange={handleSourceChange}
              fontSize={fontSize}
              onFontSizeChange={handleFontSizeChange}
              draftEnabled={draftEnabled}
              onDraftEnabledChange={handleDraftEnabledChange}
              savedAt={savedAt}
              saving={saving}
              storageError={storageError}
              onReset={handleReset}
              onRunSamples={handleTriggerSampleRun}
              runningSamples={sampleRunMutation.isPending}
              onSubmit={handleSubmit}
              submitting={createSubmissionMutation.isPending}
            />
          </section>
        ) : null}
      </div>

      <SampleRunnerDialog
        open={sampleOpen}
        onClose={() => setSampleOpen(false)}
        mode={sampleMode}
        onModeChange={setSampleMode}
        customInput={customInput}
        onCustomInputChange={setCustomInput}
        onRun={() => sampleRunMutation.mutate()}
        running={sampleRunMutation.isPending}
        errorMessage={sampleError}
        latestRun={latestSampleRun}
      />
      <SubmissionDialog
        submissionId={submissionId}
        open={submissionOpen}
        onOpenChange={setSubmissionOpen}
        errorMessage={submitError}
      />

      <p className="rounded-lg border border-dashed border-border/70 bg-card/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        题面、样例与限制来自 PostgreSQL 公开 API；隐藏测试点只存在于服务端。支持 C++20 与 Python 3
        沙箱判题，桌面端可拖拽分栏分隔条调整宽度（双击复位）。
      </p>
    </div>
  );
}

function ProblemSkeleton() {
  return (
    <div className="space-y-6" aria-label="题目加载中">
      <Skeleton className="h-8 w-24" />
      <div className="space-y-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-9 w-2/3 max-w-md" />
        <Skeleton className="h-4 w-56" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-[520px]" />
        <Skeleton className="h-[600px]" />
      </div>
    </div>
  );
}

function Limit({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Clock3;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/50 px-3 py-2">
      <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
      <div>
        <p className="text-[9px] tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="font-mono text-xs">{value}</p>
      </div>
    </div>
  );
}
