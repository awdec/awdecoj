import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Clock3,
  FileText,
  GripVertical,
  History,
  MemoryStick,
  RefreshCw,
  SearchX,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EditorPanel } from "@/features/editor/editor-panel";
import { clearDraft, loadDraft, saveDraft } from "@/features/editor/draft";
import {
  DEFAULT_SPLIT_RATIO,
  MIN_EDITOR_WIDTH,
  WORKSPACE_HANDLES_TOTAL,
  WORKSPACE_HANDLE_WIDTH,
  applyRightEdgeResize,
  clampFontSize,
  clampSplitRatio,
  computeDefaultWorkspaceWidth,
  computeEffectiveWorkspaceLayout,
  loadDraftPersistenceEnabled,
  loadFontSize,
  loadPreferredLanguage,
  loadSplitRatio,
  loadWorkspaceRightResize,
  parseLanguageParam,
  saveDraftPersistenceEnabled,
  saveFontSize,
  savePreferredLanguage,
  saveSplitRatio,
  saveWorkspaceRightResize,
  type WorkspaceRightResize,
} from "@/features/editor/preferences";
import { getProblem } from "@/features/problems/api";
import { ProblemHeading } from "@/features/problems/problem-heading";
import { ProblemStatement } from "@/features/problems/problem-statement";
import { SampleBlock } from "@/features/problems/sample-block";
import { getStarterCode } from "@/features/problems/starter";
import type { ProblemDetail } from "@/features/problems/types";
import {
  createSampleRun,
  createSubmission,
  getSampleRun,
  listSubmissions,
} from "@/features/submissions/api";
import { ProblemSubmissionsPanel } from "@/features/submissions/problem-submissions-panel";
import { isTerminalSubmissionStatus, useSubmissionQuery } from "@/features/submissions/queries";
import { SampleRunnerDialog } from "@/features/submissions/sample-runner-dialog";
import { isCustomInputTooLarge, isSampleRunBusy } from "@/features/submissions/sample-run-utils";
import { SubmissionDialog } from "@/features/submissions/submission-result";
import type { Language, SampleRunResponse } from "@/features/submissions/types";
import { usePreferredJudgeMode } from "@/features/submissions/use-preferred-judge-mode";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/features/auth/use-auth";
import { parsePageParam, serializePageParam } from "@/lib/pagination-search";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problems/$slug")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { lang?: Language; tab?: "history"; page?: number } => {
    const lang = parseLanguageParam(search.lang) ?? undefined;
    const tab = search.tab === "history" ? "history" : undefined;
    const page = tab === "history" ? serializePageParam(parsePageParam(search.page)) : undefined;
    return { lang, tab, page };
  },
  component: ProblemPage,
});

function ProblemPage() {
  const { slug } = Route.useParams();
  const navigate = Route.useNavigate();
  const { lang, tab, page } = Route.useSearch();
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
        {!notFound ? (
          <Button size="sm" onClick={() => void query.refetch()}>
            <RefreshCw aria-hidden="true" />
            重试
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <ProblemWorkspace
      key={`${query.data.id}:${userId}:${lang ?? "pref"}`}
      problem={query.data}
      userId={userId}
      initialLanguage={lang}
      onUrlLanguageChange={
        lang
          ? (nextLang) => {
              void navigate({
                search: (prev) => ({ ...prev, lang: nextLang }),
                replace: true,
              });
            }
          : undefined
      }
      leftTab={tab === "history" ? "history" : "statement"}
      onLeftTabChange={(nextTab) => {
        const currentTab = tab === "history" ? "history" : "statement";
        if (nextTab === currentTab) return;
        void navigate({
          search: (prev) => ({
            ...prev,
            tab: nextTab === "history" ? "history" : undefined,
            page: nextTab === "history" ? prev.page : undefined,
          }),
          replace: true,
        });
      }}
      historyPage={page ?? 1}
      onHistoryPageChange={(nextPage, replace = false) => {
        void navigate({
          search: (prev) => ({
            ...prev,
            tab: "history",
            page: serializePageParam(nextPage),
          }),
          replace,
        });
      }}
    />
  );
}

function ProblemWorkspace({
  problem,
  userId,
  initialLanguage,
  onUrlLanguageChange,
  leftTab,
  onLeftTabChange,
  historyPage,
  onHistoryPageChange,
}: {
  problem: ProblemDetail;
  userId: string;
  initialLanguage?: Language;
  onUrlLanguageChange?: (language: Language) => void;
  leftTab: "statement" | "history";
  onLeftTabChange: (tab: "statement" | "history") => void;
  historyPage: number;
  onHistoryPageChange: (page: number, replace?: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [draftEnabled, setDraftEnabled] = useState(() => loadDraftPersistenceEnabled());
  const [language, setLanguage] = useState<Language>(
    () => initialLanguage ?? loadPreferredLanguage(),
  );
  const [initialDraft] = useState(() =>
    draftEnabled ? loadDraft(userId, problem.slug, undefined, language) : null,
  );
  const [source, setSource] = useState(initialDraft?.source ?? getStarterCode(language));
  const [savedAt, setSavedAt] = useState<number | null>(initialDraft?.updatedAt ?? null);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [fontSize, setFontSize] = useState(() => loadFontSize());
  const [splitRatio, setSplitRatio] = useState(() => loadSplitRatio());
  const [rightResize, setRightResize] = useState<WorkspaceRightResize | null>(() =>
    loadWorkspaceRightResize(),
  );
  const [workspaceMetrics, setWorkspaceMetrics] = useState(() => ({
    availableWidth: typeof window !== "undefined" ? Math.max(0, window.innerWidth - 48) : 0,
    viewportWidth: typeof window !== "undefined" ? window.innerWidth : 0,
  }));
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [submissionOpen, setSubmissionOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"statement" | "code">("statement");
  const [sampleOpen, setSampleOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customInput, setCustomInput] = useState(problem.samples[0]?.input ?? "");
  const [latestSamplesRun, setLatestSamplesRun] = useState<SampleRunResponse | null>(null);
  const [latestCustomRun, setLatestCustomRun] = useState<SampleRunResponse | null>(null);
  const [activeRunKind, setActiveRunKind] = useState<"samples" | "custom" | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [codeVisited, setCodeVisited] = useState(false);
  const [judgeMode] = usePreferredJudgeMode();

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const statementSectionRef = useRef<HTMLElement>(null);
  const editorSectionRef = useRef<HTMLElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const sourceRef = useRef(source);
  const languageRef = useRef(language);
  const draftEnabledRef = useRef(draftEnabled);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const activeSubmissionQuery = useSubmissionQuery(submissionId);
  const solvedQuery = useQuery({
    queryKey: ["submissions", "solved", userId, problem.slug],
    queryFn: async ({ signal }) => {
      const { items } = await listSubmissions(
        { scope: "mine", problemSlug: problem.slug, verdict: "AC", page: 1, pageSize: 1 },
        signal,
      );
      return items.some((item) => item.status === "FINISHED" && item.verdict === "AC");
    },
  });
  const solved =
    solvedQuery.data === true ||
    (activeSubmissionQuery.data?.status === "FINISHED" &&
      activeSubmissionQuery.data.verdict === "AC");

  const createSubmissionMutation = useMutation({
    mutationFn: () =>
      createSubmission({ problemId: problem.id, language, judgeMode, sourceCode: source }),
    onSuccess: (response) => {
      setSubmissionId(response.submissionId);
      handleMobileViewChange("code");
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["problems"] });
      void queryClient.invalidateQueries({ queryKey: ["user-profile"] });
    },
  });

  const sampleRunMutation = useMutation({
    mutationFn: (vars: { kind: "samples" | "custom"; customInput: string | null }) =>
      createSampleRun(problem.slug, {
        language,
        sourceCode: source,
        customInput: vars.customInput,
      }),
    onSuccess: (response, vars) => {
      if (vars.kind === "custom") {
        setLatestCustomRun(response);
      } else {
        setLatestSamplesRun(response);
      }
      setActiveRunKind(vars.kind);
      setActiveRunId(response.id);
    },
  });

  const currentTrackedRun =
    activeRunKind === "custom"
      ? latestCustomRun
      : activeRunKind === "samples"
        ? latestSamplesRun
        : null;
  const sampleRunPollQuery = useQuery({
    queryKey: ["sample-run", activeRunId],
    queryFn: ({ signal }) => getSampleRun(activeRunId ?? "", signal),
    enabled: Boolean(activeRunId && currentTrackedRun && currentTrackedRun.status !== "FINISHED"),
    refetchInterval: (query) => (query.state.data?.status === "FINISHED" ? false : 600),
  });
  const activeSamplesRun =
    latestSamplesRun && sampleRunPollQuery.data?.id === latestSamplesRun.id
      ? sampleRunPollQuery.data
      : latestSamplesRun;
  const activeCustomRun =
    latestCustomRun && sampleRunPollQuery.data?.id === latestCustomRun.id
      ? sampleRunPollQuery.data
      : latestCustomRun;
  const activePendingRun =
    activeRunKind === "custom"
      ? activeCustomRun
      : activeRunKind === "samples"
        ? activeSamplesRun
        : null;
  const sampleRunBusy = isSampleRunBusy(sampleRunMutation.isPending, activePendingRun);
  const runningKind: "samples" | "custom" | null = sampleRunBusy
    ? sampleRunMutation.isPending
      ? (sampleRunMutation.variables?.kind ?? activeRunKind)
      : activeRunKind
    : null;
  const customInputTooLarge = isCustomInputTooLarge("custom", customInput);
  const codeVisible = isDesktop || mobileView === "code";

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

    // 下一次输入只会推迟保存，取消旧定时器不代表草稿已经写入。
    return () => window.clearTimeout(timer);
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

  useEffect(() => {
    function flushDraftOnPageHide() {
      if (!draftEnabledRef.current) return;
      saveDraft(
        userId,
        problem.slug,
        sourceRef.current,
        undefined,
        Date.now(),
        languageRef.current,
      );
    }
    window.addEventListener("pagehide", flushDraftOnPageHide);
    return () => window.removeEventListener("pagehide", flushDraftOnPageHide);
  }, [userId, problem.slug]);

  useEffect(() => {
    return () => dragCleanupRef.current?.();
  }, []);

  useLayoutEffect(() => {
    if (!isDesktop) {
      return;
    }
    const parent = splitContainerRef.current?.parentElement;
    function syncMetrics() {
      const nextAvailableWidth = measureParentAvailableWidth(splitContainerRef.current);
      const nextViewportWidth = window.innerWidth;
      setWorkspaceMetrics((prev) =>
        prev.availableWidth === nextAvailableWidth && prev.viewportWidth === nextViewportWidth
          ? prev
          : { availableWidth: nextAvailableWidth, viewportWidth: nextViewportWidth },
      );
    }
    syncMetrics();
    window.addEventListener("resize", syncMetrics);
    const observer =
      typeof ResizeObserver !== "undefined" && parent ? new ResizeObserver(syncMetrics) : null;
    if (observer && parent) {
      observer.observe(parent);
    }
    return () => {
      window.removeEventListener("resize", syncMetrics);
      observer?.disconnect();
    };
  }, [isDesktop]);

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
    onUrlLanguageChange?.(nextLanguage);
    setSource(nextDraft?.source ?? getStarterCode(nextLanguage));
    setSavedAt(nextDraft?.updatedAt ?? null);
    setSaving(false);
    if (createSubmissionMutation.isError) {
      createSubmissionMutation.reset();
    }
    if (sampleRunMutation.isError) {
      sampleRunMutation.reset();
    }
  }

  function handleRestoreFromHistory(restoredLang: Language, restoredSource: string) {
    setLanguage(restoredLang);
    savePreferredLanguage(restoredLang);
    onUrlLanguageChange?.(restoredLang);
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
      setStorageError(saved === null);
      setSaving(false);
    }
    setCodeVisited(true);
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

  function handleMobileViewChange(next: "statement" | "code") {
    if (next === "code") {
      setCodeVisited(true);
    }
    setMobileView(next);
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

  function handleSaveShortcut(formattedSource: string) {
    // Ctrl/Cmd+S is an explicit draft save, not a submission. Update the ref
    // synchronously so an immediate navigation cannot persist the pre-format text.
    sourceRef.current = formattedSource;
    setSource(formattedSource);
    if (createSubmissionMutation.isError) {
      createSubmissionMutation.reset();
    }
    if (!draftEnabledRef.current) {
      setSaving(false);
      return;
    }
    const saved = saveDraft(
      userId,
      problem.slug,
      formattedSource,
      undefined,
      Date.now(),
      languageRef.current,
    );
    if (saved) {
      setSavedAt(saved.updatedAt);
      setStorageError(false);
    } else {
      setStorageError(true);
    }
    setSaving(false);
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
    setCustomOpen(false);
    setSubmissionId(null);
    setSubmissionOpen(true);
    createSubmissionMutation.mutate();
  }

  function canTriggerRun() {
    const sourceBytes = new TextEncoder().encode(source).length;
    return !sampleRunBusy && source.trim().length > 0 && sourceBytes <= 64 * 1024;
  }

  function triggerPublicSamplesRun() {
    if (!canTriggerRun()) {
      return;
    }
    sampleRunMutation.mutate({ kind: "samples", customInput: null });
  }

  function triggerCustomTestRun() {
    if (!canTriggerRun() || customInputTooLarge) {
      return;
    }
    sampleRunMutation.mutate({ kind: "custom", customInput });
  }

  function handleTriggerSampleRun() {
    setSubmissionOpen(false);
    setCustomOpen(false);
    setSampleOpen(true);
    triggerPublicSamplesRun();
  }

  function handleOpenCustomTest() {
    setSubmissionOpen(false);
    setSampleOpen(false);
    // 自定义测试先打开弹窗供填写/核对 stdin，避免每次打开都消耗每分钟 5 次的运行配额。
    setCustomOpen(true);
    if (sampleRunMutation.isError && sampleRunMutation.variables?.kind !== "custom") {
      sampleRunMutation.reset();
    }
  }

  function measureParentAvailableWidth(element: HTMLElement | null): number {
    const parent = element?.parentElement;
    if (!parent) {
      return typeof window !== "undefined" ? Math.max(0, window.innerWidth - 48) : 0;
    }
    const style = window.getComputedStyle(parent);
    const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    return Math.max(0, parent.clientWidth - padX);
  }

  function captureCurrentRightLayout(): {
    layout: WorkspaceRightResize;
    availableWidth: number;
  } | null {
    const container = splitContainerRef.current;
    const statementEl = statementSectionRef.current;
    const editorEl = editorSectionRef.current;
    if (!container || !statementEl || !editorEl) {
      return null;
    }
    const availableWidth = measureParentAvailableWidth(container);
    const parent = container.parentElement;
    const parentPadLeft = parent ? parseFloat(window.getComputedStyle(parent).paddingLeft) || 0 : 0;
    const contentLeft = parent ? parent.getBoundingClientRect().left + parentPadLeft : 0;
    const containerRect = container.getBoundingClientRect();
    const statementRect = statementEl.getBoundingClientRect();
    const editorRect = editorEl.getBoundingClientRect();
    return {
      availableWidth,
      layout: {
        statementWidth: Math.round(statementRect.width),
        editorWidth: Math.round(editorRect.width),
        leftOffset: Math.round(Math.max(0, containerRect.left - contentLeft)),
      },
    };
  }

  function startSplitDrag(event: React.PointerEvent<HTMLDivElement>) {
    const container = splitContainerRef.current;
    if (!container) {
      return;
    }
    event.preventDefault();
    dragCleanupRef.current?.();
    const rect = container.getBoundingClientRect();
    const availableWidth = measureParentAvailableWidth(container);
    const activeLayout = rightResize
      ? computeEffectiveWorkspaceLayout(rightResize, availableWidth)
      : null;
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    let latestRatio = activeLayout ? activeLayout.splitRatio : splitRatio;
    let latestLayout = rightResize;

    function cleanupDrag() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onFinish);
      window.removeEventListener("pointercancel", onFinish);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      dragCleanupRef.current = null;
    }

    function onMove(moveEvent: PointerEvent) {
      if (activeLayout) {
        const totalContent = activeLayout.statementWidth + activeLayout.editorWidth;
        if (totalContent <= 0) {
          return;
        }
        const nextRatio = clampSplitRatio(
          ((moveEvent.clientX - rect.left - WORKSPACE_HANDLE_WIDTH / 2) / totalContent) * 100,
        );
        const nextStatement = Math.round((totalContent * nextRatio) / 100);
        const nextEditor = Math.round(totalContent - nextStatement);
        const nextLayout: WorkspaceRightResize = {
          statementWidth: nextStatement,
          editorWidth: nextEditor,
          leftOffset: activeLayout.leftOffset,
        };
        latestRatio = nextRatio;
        latestLayout = nextLayout;
        setSplitRatio(nextRatio);
        setRightResize(nextLayout);
        return;
      }
      const totalContent = rect.width - WORKSPACE_HANDLES_TOTAL;
      if (totalContent <= 0) {
        return;
      }
      const nextRatio = clampSplitRatio(
        ((moveEvent.clientX - rect.left - WORKSPACE_HANDLE_WIDTH / 2) / totalContent) * 100,
      );
      latestRatio = nextRatio;
      setSplitRatio(nextRatio);
    }

    function onFinish() {
      cleanupDrag();
      saveSplitRatio(latestRatio);
      if (latestLayout) {
        saveWorkspaceRightResize(latestLayout);
      }
    }

    dragCleanupRef.current = cleanupDrag;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onFinish);
    window.addEventListener("pointercancel", onFinish);
  }

  function startRightResizeDrag(event: React.PointerEvent<HTMLDivElement>) {
    const snapshot = captureCurrentRightLayout();
    if (!snapshot) {
      return;
    }
    event.preventDefault();
    dragCleanupRef.current?.();
    const startX = event.clientX;
    const { layout: startLayout, availableWidth: nextAvailableWidth } = snapshot;
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    let latestLayout = startLayout;

    function cleanupDrag() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onFinish);
      window.removeEventListener("pointercancel", onFinish);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      dragCleanupRef.current = null;
    }

    function onMove(moveEvent: PointerEvent) {
      const nextLayout = applyRightEdgeResize(
        startLayout,
        startLayout.editorWidth + (moveEvent.clientX - startX),
        nextAvailableWidth,
      );
      latestLayout = nextLayout;
      setWorkspaceMetrics((prev) =>
        prev.availableWidth === nextAvailableWidth
          ? prev
          : { ...prev, availableWidth: nextAvailableWidth },
      );
      setRightResize(nextLayout);
    }

    function onFinish() {
      cleanupDrag();
      saveWorkspaceRightResize(latestLayout);
    }

    dragCleanupRef.current = cleanupDrag;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onFinish);
    window.addEventListener("pointercancel", onFinish);
  }

  function updateSplitByDelta(delta: number) {
    if (rightResize) {
      const availableWidth = measureParentAvailableWidth(splitContainerRef.current);
      const effective = computeEffectiveWorkspaceLayout(rightResize, availableWidth);
      const totalContent = effective.statementWidth + effective.editorWidth;
      if (totalContent <= 0) {
        return;
      }
      const nextRatio = clampSplitRatio(effective.splitRatio + delta);
      const nextStatement = Math.round((totalContent * nextRatio) / 100);
      const nextEditor = Math.round(totalContent - nextStatement);
      const nextLayout: WorkspaceRightResize = {
        statementWidth: nextStatement,
        editorWidth: nextEditor,
        leftOffset: effective.leftOffset,
      };
      setSplitRatio(nextRatio);
      setRightResize(nextLayout);
      saveSplitRatio(nextRatio);
      saveWorkspaceRightResize(nextLayout);
      return;
    }
    const next = clampSplitRatio(splitRatio + delta);
    setSplitRatio(next);
    saveSplitRatio(next);
  }

  function resetSplitRatio() {
    if (rightResize) {
      const availableWidth = measureParentAvailableWidth(splitContainerRef.current);
      const effective = computeEffectiveWorkspaceLayout(rightResize, availableWidth);
      const totalContent = effective.statementWidth + effective.editorWidth;
      const nextStatement = Math.round((totalContent * DEFAULT_SPLIT_RATIO) / 100);
      const nextEditor = Math.round(totalContent - nextStatement);
      const nextLayout: WorkspaceRightResize = {
        statementWidth: nextStatement,
        editorWidth: nextEditor,
        leftOffset: effective.leftOffset,
      };
      setSplitRatio(DEFAULT_SPLIT_RATIO);
      setRightResize(nextLayout);
      saveSplitRatio(DEFAULT_SPLIT_RATIO);
      saveWorkspaceRightResize(nextLayout);
      return;
    }
    setSplitRatio(DEFAULT_SPLIT_RATIO);
    saveSplitRatio(DEFAULT_SPLIT_RATIO);
  }

  function updateRightWidthByDelta(delta: number) {
    const snapshot = captureCurrentRightLayout();
    if (!snapshot) {
      return;
    }
    const nextLayout = applyRightEdgeResize(
      snapshot.layout,
      snapshot.layout.editorWidth + delta,
      snapshot.availableWidth,
    );
    setWorkspaceMetrics((prev) =>
      prev.availableWidth === snapshot.availableWidth
        ? prev
        : { ...prev, availableWidth: snapshot.availableWidth },
    );
    setRightResize(nextLayout);
    saveWorkspaceRightResize(nextLayout);
  }

  function resetRightWidth() {
    setRightResize(null);
    saveWorkspaceRightResize(null);
  }

  function resetWorkspaceLayout() {
    setSplitRatio(DEFAULT_SPLIT_RATIO);
    setRightResize(null);
    saveSplitRatio(DEFAULT_SPLIT_RATIO);
    saveWorkspaceRightResize(null);
  }

  const showStatement = isDesktop || mobileView === "statement";
  const renderCode = codeVisible || codeVisited;
  const submitError =
    createSubmissionMutation.error instanceof Error ? createSubmissionMutation.error.message : null;
  const sampleRunError =
    sampleRunMutation.error instanceof Error ? sampleRunMutation.error.message : null;
  const sampleRunErrorKind = sampleRunMutation.variables?.kind ?? null;

  const { availableWidth, viewportWidth } = workspaceMetrics;
  const effectiveLayout =
    isDesktop && rightResize && availableWidth > 0
      ? computeEffectiveWorkspaceLayout(rightResize, availableWidth)
      : null;
  const displayedSplitRatio = effectiveLayout ? effectiveLayout.splitRatio : splitRatio;
  const defaultWorkspaceWidth = computeDefaultWorkspaceWidth(viewportWidth, availableWidth);
  const displayedEditorWidth = effectiveLayout
    ? Math.round(effectiveLayout.editorWidth)
    : Math.round(
        Math.max(0, defaultWorkspaceWidth - WORKSPACE_HANDLES_TOTAL) * ((100 - splitRatio) / 100),
      );
  const contentAvailable = Math.max(0, availableWidth - WORKSPACE_HANDLES_TOTAL);
  const displayedLeftOffset = effectiveLayout
    ? effectiveLayout.leftOffset
    : Math.max(0, (availableWidth - defaultWorkspaceWidth) / 2);
  const displayedStatementWidth = effectiveLayout
    ? effectiveLayout.statementWidth
    : Math.max(0, defaultWorkspaceWidth - WORKSPACE_HANDLES_TOTAL) * (splitRatio / 100);
  const maxEditorWidth = Math.max(
    MIN_EDITOR_WIDTH,
    Math.round(contentAvailable - displayedLeftOffset - displayedStatementWidth),
  );
  const layoutModified = splitRatio !== DEFAULT_SPLIT_RATIO || rightResize !== null;

  const desktopGridStyle: CSSProperties | undefined = isDesktop
    ? effectiveLayout
      ? {
          width: `${effectiveLayout.totalWidth}px`,
          marginLeft: `${effectiveLayout.leftOffset}px`,
          gridTemplateColumns: `${effectiveLayout.statementWidth}px ${WORKSPACE_HANDLE_WIDTH}px ${effectiveLayout.editorWidth}px`,
          gridTemplateRows: "auto minmax(0, 1fr)",
        }
      : {
          gridTemplateColumns: `minmax(0, ${splitRatio}fr) ${WORKSPACE_HANDLE_WIDTH}px minmax(0, ${100 - splitRatio}fr)`,
          gridTemplateRows: "auto minmax(0, 1fr)",
        }
    : undefined;

  return (
    <div
      ref={splitContainerRef}
      className={cn(
        "problem-workspace animate-rise relative flex flex-col gap-3.5 lg:grid lg:h-[calc(100dvh-6rem)] lg:min-h-0 lg:gap-0",
        !effectiveLayout && "lg:mx-auto lg:w-[min(100%,max(69rem,72vw))]",
      )}
      style={desktopGridStyle}
    >
      <div className="min-w-0 lg:col-start-1 lg:row-start-1 lg:pb-6">
        <ProblemHeading problem={problem} solved={solved} />
      </div>

      <div className="flex flex-wrap items-center gap-4 lg:col-start-3 lg:row-start-1 lg:items-start lg:pb-6">
        <div role="group" aria-label="时空限制" className="flex flex-wrap items-center gap-4">
          <Limit icon={Clock3} label="时间限制" value={`${problem.timeLimitMs} ms`} />
          <Limit icon={MemoryStick} label="内存限制" value={`${problem.memoryLimitMb} MiB`} />
        </div>
        <Button
          size="sm"
          className={cn("lg:hidden", mobileView === "code" && "hidden")}
          onClick={() => handleMobileViewChange("code")}
        >
          开始编码
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>

      <div className="lg:hidden">
        <Tabs
          value={mobileView}
          onValueChange={(value) => handleMobileViewChange(value as "statement" | "code")}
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

      {showStatement ? (
        <section
          ref={statementSectionRef}
          className="min-w-0 lg:col-start-1 lg:row-start-2 lg:h-full lg:min-h-0 lg:overflow-y-auto"
          aria-label="题面"
        >
          <Card className="min-h-full overflow-hidden">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 border-b border-border/60 py-3">
              <div
                role="tablist"
                aria-label="题目信息视图"
                className="inline-flex items-center gap-1 rounded-lg bg-muted/40 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === "statement"}
                  onClick={() => onLeftTabChange("statement")}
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
                  role="tab"
                  aria-selected={leftTab === "history"}
                  onClick={() => onLeftTabChange("history")}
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
            </CardHeader>

            <CardContent className="space-y-8 pt-6">
              {leftTab === "statement" ? (
                <>
                  <ProblemStatement markdown={problem.statementMd} problemSlug={problem.slug} />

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
                  page={historyPage}
                  onPageChange={onHistoryPageChange}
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
          aria-valuenow={Math.round(displayedSplitRatio)}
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
          className="group flex h-full min-h-0 cursor-col-resize items-center justify-center rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:col-start-2 lg:row-start-1 lg:row-span-2"
        >
          <span className="flex h-16 w-1.5 items-center justify-center rounded-full bg-border/60 transition-colors group-hover:bg-primary/60 group-focus-visible:bg-primary/60">
            <GripVertical className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
          </span>
        </div>
      ) : null}

      {renderCode ? (
        // 移动端首次切到代码 Tab 才挂载编辑器；之后切换 Tab 仅隐藏不卸载，保留撤销栈与光标。
        <section
          ref={editorSectionRef}
          className={cn(
            "min-w-0 lg:col-start-3 lg:row-start-2 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto",
            !codeVisible && "hidden",
          )}
          aria-label="代码与提交"
        >
          <div className="lg:flex lg:min-h-full lg:flex-1 lg:flex-col">
            <EditorPanel
              problem={problem}
              userId={userId}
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
              onOpenCustomTest={handleOpenCustomTest}
              runningCustom={runningKind === "custom"}
              onRunSamples={handleTriggerSampleRun}
              runningSamples={runningKind === "samples"}
              customInputTooLarge={customInputTooLarge}
              onSubmit={handleSubmit}
              submitting={createSubmissionMutation.isPending}
              onSaveShortcut={handleSaveShortcut}
              layoutModified={layoutModified}
              onResetLayout={resetWorkspaceLayout}
            />
          </div>
        </section>
      ) : null}

      {isDesktop ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整编辑器右侧宽度（双击恢复默认宽度）"
          aria-valuenow={displayedEditorWidth}
          aria-valuemin={Math.min(MIN_EDITOR_WIDTH, maxEditorWidth)}
          aria-valuemax={maxEditorWidth}
          tabIndex={0}
          onPointerDown={startRightResizeDrag}
          onDoubleClick={resetRightWidth}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              updateRightWidthByDelta(-24);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              updateRightWidthByDelta(24);
            } else if (event.key === "Home") {
              event.preventDefault();
              resetRightWidth();
            }
          }}
          className="group absolute top-0 -right-3 bottom-0 flex w-3 cursor-col-resize items-center justify-center rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex h-16 w-1.5 items-center justify-center rounded-full bg-border/60 transition-colors group-hover:bg-primary/60 group-focus-visible:bg-primary/60">
            <GripVertical className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
          </span>
        </div>
      ) : null}

      <SampleRunnerDialog
        open={sampleOpen}
        onClose={() => setSampleOpen(false)}
        mode="samples"
        onRun={triggerPublicSamplesRun}
        running={sampleRunBusy}
        errorMessage={sampleRunErrorKind === "samples" ? sampleRunError : null}
        latestRun={activeSamplesRun}
      />
      <SampleRunnerDialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        mode="custom"
        customInput={customInput}
        onCustomInputChange={(value) => {
          setCustomInput(value);
          if (sampleRunMutation.isError && sampleRunMutation.variables?.kind === "custom") {
            sampleRunMutation.reset();
          }
        }}
        onRun={triggerCustomTestRun}
        running={sampleRunBusy}
        errorMessage={sampleRunErrorKind === "custom" ? sampleRunError : null}
        latestRun={activeCustomRun}
      />
      <SubmissionDialog
        submissionId={submissionId}
        open={submissionOpen}
        onOpenChange={setSubmissionOpen}
        errorMessage={submitError}
      />
    </div>
  );
}

function ProblemSkeleton() {
  return (
    <div className="space-y-6" aria-label="题目加载中">
      <div className="space-y-3">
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
    <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card/70 px-3.5 py-2 shadow-xs">
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <div>
        <p className="text-[10px] leading-3 text-muted-foreground">{label}</p>
        <p className="mt-0.5 font-mono text-xs font-medium tabular-nums">{value}</p>
      </div>
    </div>
  );
}
