import { useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  History,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/use-auth";
import { listSubmissions } from "@/features/submissions/api";
import { JudgeModeBadge } from "@/features/submissions/judge-mode-badge";
import { isTerminalSubmissionStatus } from "@/features/submissions/queries";
import {
  languageLabels,
  submissionStatusLabels,
  type Language,
  type Verdict,
} from "@/features/submissions/types";
import { VerdictBadge } from "@/features/submissions/verdict-badge";
import { parsePageParam, serializePageParam } from "@/lib/pagination-search";
import { useDebouncedValue } from "@/lib/use-debounced-value";

export const Route = createFileRoute("/submissions/")({
  validateSearch: (search: Record<string, unknown>): { page?: number; scope?: "all" } => ({
    scope: search.scope === "all" ? "all" : undefined,
    page: serializePageParam(parsePageParam(search.page)),
  }),
  component: SubmissionsPage,
});

const PAGE_SIZE = 10;

function SubmissionsPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const { isAdmin } = useAuth();
  const scope: "mine" | "all" = search.scope === "all" ? "all" : "mine";
  const page = search.page ?? 1;
  const [problemQuery, setProblemQuery] = useState("");
  const [username, setUsername] = useState("");
  const [verdict, setVerdict] = useState<Verdict | "all">("all");
  const [language, setLanguage] = useState<Language | "all">("all");
  const debouncedProblemQuery = useDebouncedValue(problemQuery, 250);
  const debouncedUsername = useDebouncedValue(username, 250);
  const effectiveScope = isAdmin ? scope : "mine";

  function setPage(next: number, replace = false) {
    void navigate({
      search: (prev) => ({ ...prev, page: serializePageParam(Math.max(1, next)) }),
      replace,
    });
  }

  function setScope(next: "mine" | "all") {
    void navigate({
      search: (prev) => ({
        ...prev,
        scope: next === "all" ? "all" : undefined,
        page: undefined,
      }),
      replace: true,
    });
  }

  const query = useQuery({
    queryKey: [
      "submissions",
      "global",
      effectiveScope,
      debouncedProblemQuery,
      debouncedUsername,
      verdict,
      language,
      page,
    ],
    queryFn: ({ signal }) =>
      listSubmissions(
        {
          page,
          pageSize: PAGE_SIZE,
          problemQuery: debouncedProblemQuery,
          username: debouncedUsername,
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

  useEffect(() => {
    const data = query.data;
    if (!data || query.isPlaceholderData || query.isFetching) return;
    const maxPage = Math.max(1, data.totalPages);
    if (page > maxPage) {
      void navigate({
        search: (prev) => ({ ...prev, page: serializePageParam(maxPage) }),
        replace: true,
      });
    }
  }, [navigate, page, query.data, query.isFetching, query.isPlaceholderData]);

  function resetFilters() {
    setProblemQuery("");
    setUsername("");
    setVerdict("all");
    setLanguage("all");
    if (page !== 1) setPage(1, true);
  }

  return (
    <div className="submissions-library animate-rise flex h-full flex-col gap-4">
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">提交记录</h1>
        </div>
        {isAdmin ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={effectiveScope === "mine" ? "default" : "outline"}
              onClick={() => setScope("mine")}
            >
              仅看自己
            </Button>
            <Button
              type="button"
              size="sm"
              variant={effectiveScope === "all" ? "default" : "outline"}
              onClick={() => setScope("all")}
            >
              全部提交
            </Button>
          </div>
        ) : null}
      </div>

      <Card className="shrink-0 bg-card/60">
        <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:flex-wrap sm:items-center">
          <Input
            type="search"
            value={problemQuery}
            onChange={(event) => {
              setProblemQuery(event.target.value);
              if (page !== 1) setPage(1, true);
            }}
            placeholder="按题号筛选（如 P1001）"
            aria-label="按题号筛选"
            className="sm:max-w-xs"
          />

          <Input
            type="search"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              if (page !== 1) setPage(1, true);
            }}
            placeholder="按提交用户名搜索（如 admin）"
            aria-label="按提交用户名搜索"
            className="sm:max-w-xs"
          />

          <select
            aria-label="按结果筛选"
            value={verdict}
            onChange={(event) => {
              setVerdict(event.target.value as Verdict | "all");
              if (page !== 1) setPage(1, true);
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
              if (page !== 1) setPage(1, true);
            }}
            className="h-9 rounded-md border border-border/70 bg-background px-3 text-xs"
          >
            <option value="all">全部语言</option>
            <option value="cpp20">C++20</option>
            <option value="python3">Python 3</option>
          </select>

          {problemQuery || username || verdict !== "all" || language !== "all" ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              重置筛选
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {query.isPending ? (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : query.isError && !query.data ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Card className="border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <TriangleAlert className="size-8 text-destructive" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium">提交记录加载失败</p>
                <p className="text-xs text-muted-foreground">请检查网络连接或稍后重试。</p>
              </div>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  重试
                </Button>
                {page > 1 ? (
                  <Button size="sm" variant="ghost" onClick={() => setPage(1, true)}>
                    回到第 1 页
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : !query.data || query.data.items.length === 0 ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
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
        </div>
      ) : (
        <>
          <div
            role="region"
            aria-label="提交记录列表"
            tabIndex={0}
            className="min-h-0 flex-1 overflow-auto rounded-xl border border-border/70 bg-card/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <table className="w-full min-w-[68rem] table-fixed text-left text-xs">
              <caption className="sr-only">提交记录列表</caption>
              <colgroup>
                <col className="w-28" />
                <col />
                <col className="w-40" />
                <col className="w-36" />
                <col className="w-20" />
                <col className="w-20" />
                <col className="w-24" />
                <col className="w-40" />
                <col className="w-20" />
              </colgroup>
              <thead className="bg-muted/30 text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    结果
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    题目
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    提交用户
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    语言
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    通过
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    耗时
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    内存
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    提交时间
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/20"
                  >
                    <td className="px-3 py-3 align-middle">
                      {item.verdict ? (
                        <VerdictBadge verdict={item.verdict} showDescription={false} />
                      ) : (
                        <Badge variant="secondary" className="gap-1 px-2 text-[10px]">
                          <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                          {submissionStatusLabels[item.status] ?? item.status}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <Link
                        to="/problems/$slug"
                        params={{ slug: item.problem.slug }}
                        title={`${item.problem.code} ${item.problem.title}`}
                        className="block truncate text-sm font-medium hover:text-primary hover:underline"
                      >
                        <span className="mr-1.5 font-mono text-xs text-muted-foreground">
                          {item.problem.code}
                        </span>
                        {item.problem.title}
                      </Link>
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <span className="block truncate font-medium" title={item.username}>
                        {item.username}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <div className="flex flex-nowrap items-center gap-1 whitespace-nowrap">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {languageLabels[item.language]}
                        </Badge>
                        <JudgeModeBadge mode={item.judgeMode} />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono whitespace-nowrap text-muted-foreground align-middle">
                      {item.judgeMode === "ioi" && item.passedCount !== null
                        ? `${item.passedCount}/${item.totalCount}`
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-right font-mono whitespace-nowrap text-muted-foreground align-middle">
                      {item.timeMs === null ? "—" : `${item.timeMs} ms`}
                    </td>
                    <td className="px-3 py-3 text-right font-mono whitespace-nowrap text-muted-foreground align-middle">
                      {item.memoryKb === null ? "—" : `${(item.memoryKb / 1024).toFixed(1)} MiB`}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] whitespace-nowrap text-muted-foreground align-middle">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="px-3 py-3 text-right align-middle">
                      <Link
                        to="/submissions/$id"
                        params={{ id: item.id }}
                        className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-primary hover:underline"
                      >
                        详情
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="h-8 shrink-0">
            <Pagination
              page={query.data.page}
              totalPages={query.data.totalPages}
              onPageChange={setPage}
            />
          </div>
        </>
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
