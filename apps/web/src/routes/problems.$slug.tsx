import { useEffect, useRef, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Clock3,
  FileText,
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
import { clampFontSize, loadFontSize, saveFontSize } from "@/features/editor/preferences";
import { getProblem } from "@/features/problems/api";
import { DifficultyBadge } from "@/features/problems/difficulty-badge";
import { ProblemStatement } from "@/features/problems/problem-statement";
import { SampleBlock } from "@/features/problems/sample-block";
import { defaultStarterCode } from "@/features/problems/starter";
import type { ProblemDetail } from "@/features/problems/types";
import { createSubmission } from "@/features/submissions/api";
import { ApiRequestError } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problems/$slug")({
  component: ProblemPage,
});

function ProblemPage() {
  const { slug } = Route.useParams();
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

  return <ProblemWorkspace key={query.data.id} problem={query.data} />;
}

function ProblemWorkspace({ problem }: { problem: ProblemDetail }) {
  const [initialDraft] = useState(() => loadDraft(problem.id));
  const [source, setSource] = useState(initialDraft?.source ?? defaultStarterCode);
  const [savedAt, setSavedAt] = useState<number | null>(initialDraft?.updatedAt ?? null);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [fontSize, setFontSize] = useState(() => loadFontSize());
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"statement" | "code">("statement");
  const sourceRef = useRef(source);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const createSubmissionMutation = useMutation({
    mutationFn: () => createSubmission({ problemId: problem.id, sourceCode: source }),
    onSuccess: (response) => {
      setSubmissionId(response.submissionId);
      setMobileView("code");
    },
  });

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    document.title = `${problem.code} · ${problem.title} — Modern OJ`;
    return () => {
      document.title = "Modern OJ";
    };
  }, [problem]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const draft = saveDraft(problem.id, source);
      if (draft) {
        setSavedAt(draft.updatedAt);
        setStorageError(false);
      } else {
        setStorageError(true);
      }
      setSaving(false);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [problem.id, source]);

  useEffect(() => {
    const currentProblemId = problem.id;
    return () => {
      saveDraft(currentProblemId, sourceRef.current);
    };
  }, [problem.id]);

  function handleSourceChange(next: string) {
    setSource(next);
    setSaving(true);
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
    clearDraft(problem.id);
    const draft = saveDraft(problem.id, defaultStarterCode);
    setSource(defaultStarterCode);
    setSavedAt(draft?.updatedAt ?? null);
    setStorageError(draft === null);
    setSaving(false);
  }

  function handleSubmit() {
    if (createSubmissionMutation.isPending) {
      return;
    }
    createSubmissionMutation.mutate();
  }

  const showStatement = isDesktop || mobileView === "statement";
  const showCode = isDesktop || mobileView === "code";
  const submitError =
    createSubmissionMutation.error instanceof Error ? createSubmissionMutation.error.message : null;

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
          D3 · go-judge 判题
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

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {showStatement ? (
          <section className="min-w-0" aria-label="题面">
            <Card className="overflow-hidden">
              <CardHeader className="flex-row items-center justify-between gap-3 border-b border-border/60 py-4">
                <div className="flex items-center gap-2">
                  <FileText className="size-4 text-primary" aria-hidden="true" />
                  <h2 className="text-sm font-semibold">题面</h2>
                </div>
                <span className="text-[10px] text-muted-foreground">Markdown · KaTeX 公式</span>
              </CardHeader>
              <CardContent className="space-y-8 pt-6">
                <ProblemStatement markdown={problem.statementMd} />

                <div className="space-y-5 border-t border-border/60 pt-6">
                  <h2 className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                    样例
                  </h2>
                  {problem.samples.map((sample, index) => (
                    <SampleBlock key={index} sample={sample} index={index} />
                  ))}
                </div>
              </CardContent>
            </Card>
          </section>
        ) : null}

        {showCode ? (
          <section className="min-w-0" aria-label="代码与提交">
            <EditorPanel
              problem={problem}
              source={source}
              onSourceChange={handleSourceChange}
              fontSize={fontSize}
              onFontSizeChange={handleFontSizeChange}
              savedAt={savedAt}
              saving={saving}
              storageError={storageError}
              onReset={handleReset}
              onSubmit={handleSubmit}
              submitting={createSubmissionMutation.isPending}
              submitError={submitError}
              submissionId={submissionId}
            />
          </section>
        ) : null}
      </div>

      <p className="rounded-lg border border-dashed border-border/70 bg-card/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        题面、样例与限制来自 PostgreSQL 公开 API；隐藏测试点只存在于服务端。提交由独立 Worker 在
        go-judge 沙箱中编译并运行全部测试点，结果写回数据库。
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
