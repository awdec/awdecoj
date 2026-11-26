import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, History, LoaderCircle, RotateCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/use-auth";
import { listSubmissions } from "@/features/submissions/api";
import { isTerminalSubmissionStatus } from "@/features/submissions/queries";
import { languageLabels, type Language, type Verdict } from "@/features/submissions/types";
import { VerdictBadge } from "@/features/submissions/verdict-badge";
import { useDebouncedValue } from "@/lib/use-debounced-value";

export const Route = createFileRoute("/submissions/")({
  component: SubmissionsPage,
});

const PAGE_SIZE = 12;

function SubmissionsPage() {
  const { isAdmin } = useAuth();
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [problemSlug, setProblemSlug] = useState("");
  const [verdict, setVerdict] = useState<Verdict | "all">("all");
  const [language, setLanguage] = useState<Language | "all">("all");
  const [page, setPage] = useState(1);
  const debouncedSlug = useDebouncedValue(problemSlug, 250);
  const effectiveScope = isAdmin ? scope : "mine";

  const query = useQuery({
    queryKey: ["submissions", "global", effectiveScope, debouncedSlug, verdict, language, page],
    queryFn: ({ signal }) =>
      listSubmissions(
        {
          page,
          pageSize: PAGE_SIZE,
          problemSlug: debouncedSlug,
          verdict,
          language,
          scope: effectiveScope,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => {
      const items = q.state.data?.items ?? [];
      return items.some((item) => !isTerminalSubmissionStatus(item.status)) ? 1200 : false;
    },
  });

  function resetFilters() {
    setProblemSlug("");
    setVerdict("all");
    setLanguage("all");
    setPage(1);
  }

  return (
    <div className="animate-rise space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Badge variant="outline" className="border-primary/25 bg-primary/5 text-primary">
            {effectiveScope === "all" ? "全站提交（管理员视角）" : "当前账号专属"}
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">提交记录</h1>
          <p className="text-sm text-muted-foreground">
            {effectiveScope === "all"
              ? "展示全站用户的判题提交记录，支持按题目、语言与判题结果筛选。"
              : "展示当前登录账号创建的全部判题提交，支持按题目、语言与判题结果筛选。"}
          </p>
        </div>
        {isAdmin ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={effectiveScope === "mine" ? "default" : "outline"}
              onClick={() => {
                setScope("mine");
                setPage(1);
              }}
            >
              仅看自己
            </Button>
            <Button
              type="button"
              size="sm"
              variant={effectiveScope === "all" ? "default" : "outline"}
              onClick={() => {
                setScope("all");
                setPage(1);
              }}
            >
              全部提交
            </Button>
          </div>
        ) : null}
      </div>

      <Card className="bg-card/60">
        <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center">
          <Input
            value={problemSlug}
            onChange={(event) => {
              setProblemSlug(event.target.value);
              setPage(1);
            }}
            placeholder="按题目 slug 筛选（如 a-plus-b）"
            aria-label="按题目 slug 筛选"
            className="sm:max-w-xs"
          />

          <select
            aria-label="按结果筛选"
            value={verdict}
            onChange={(event) => {
              setVerdict(event.target.value as Verdict | "all");
              setPage(1);
            }}
            className="h-9 rounded-md border border-border/70 bg-background px-3 text-xs"
          >
            <option value="all">全部结果</option>
            {(["AC", "WA", "TLE", "MLE", "RE", "OLE", "CE", "SE"] as const).map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <select
            aria-label="按语言筛选"
            value={language}
            onChange={(event) => {
              setLanguage(event.target.value as Language | "all");
              setPage(1);
            }}
            className="h-9 rounded-md border border-border/70 bg-background px-3 text-xs"
          >
            <option value="all">全部语言</option>
            <option value="cpp20">C++20</option>
            <option value="python3">Python 3</option>
          </select>

          {problemSlug || verdict !== "all" || language !== "all" ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              重置筛选
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {query.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : !query.data || query.data.items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <History className="size-8 text-muted-foreground/50" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium">暂无匹配的提交记录</p>
              <p className="text-xs text-muted-foreground">
                前往题库选择一道题目并提交 C++20 或 Python 3 代码，记录将自动显示在这里。
              </p>
            </div>
            <Button size="sm" asChild className="mt-2">
              <Link to="/problems">浏览题库</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card/60">
            <div className="divide-y divide-border/60">
              {query.data.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    {item.verdict ? (
                      <VerdictBadge verdict={item.verdict} showDescription={false} />
                    ) : (
                      <Badge variant="secondary" className="gap-1">
                        <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                        {item.status}
                      </Badge>
                    )}
                    <Link
                      to="/problems/$slug"
                      params={{ slug: item.problem.slug }}
                      className="text-sm font-medium hover:text-primary hover:underline"
                    >
                      <span className="mr-1.5 font-mono text-xs text-muted-foreground">
                        {item.problem.code}
                      </span>
                      {item.problem.title}
                    </Link>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {languageLabels[item.language]}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span className="font-mono">
                      通过 {item.passedCount}/{item.totalCount}
                    </span>
                    <span className="font-mono">
                      {item.timeMs === null ? "—" : `${item.timeMs} ms`}
                    </span>
                    <span className="font-mono">
                      {item.memoryKb === null ? "—" : `${(item.memoryKb / 1024).toFixed(1)} MiB`}
                    </span>
                    <span className="font-mono text-[11px]">{formatDateTime(item.createdAt)}</span>
                    <Link
                      to="/submissions/$id"
                      params={{ id: item.id }}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      详情
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Pagination
            page={query.data.page}
            totalPages={query.data.totalPages}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}
