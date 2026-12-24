import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { listAdminProblems } from "@/features/admin-problems/api";
import type { ProblemVisibility } from "@/features/admin-problems/types";
import { VisibilityBadge } from "@/features/admin-problems/visibility-badge";
import { useAuth } from "@/features/auth/use-auth";
import { DifficultyBadge } from "@/features/problems/difficulty-badge";
import { fitPageSize } from "@/features/problems/page-size";
import { parsePageParam, serializePageParam } from "@/lib/pagination-search";
import { useDebouncedValue } from "@/lib/use-debounced-value";

export const Route = createFileRoute("/admin/problems/")({
  validateSearch: (search: Record<string, unknown>): { page?: number } => ({
    page: serializePageParam(parsePageParam(search.page)),
  }),
  component: AdminProblemsListPage,
});

const visibilityOptions: { value: "ALL" | ProblemVisibility; label: string }[] = [
  { value: "ALL", label: "全部状态" },
  { value: "DRAFT", label: "草稿" },
  { value: "PUBLIC", label: "已发布" },
  { value: "CONTEST_ONLY", label: "仅比赛" },
  { value: "ARCHIVED", label: "已归档" },
];

function AdminProblemsListPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const page = search.page ?? 1;
  const { canManageProblems } = useAuth();
  const [queryText, setQueryText] = useState("");
  const debouncedQuery = useDebouncedValue(queryText, 250);
  const [visibility, setVisibility] = useState<"ALL" | ProblemVisibility>("ALL");
  const listArea = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(0);

  function setPage(next: number, replace = false) {
    void navigate({
      search: (prev) => ({ ...prev, page: serializePageParam(Math.max(1, next)) }),
      replace,
    });
  }

  // Measure available height and fit as many rows as possible — avoids both
  // scrollbars and large empty gaps regardless of viewport size.
  useLayoutEffect(() => {
    const area = listArea.current;
    if (!area) return;
    function measure(element: HTMLDivElement) {
      const style = getComputedStyle(element);
      const size = fitPageSize(
        element.getBoundingClientRect().height,
        parseFloat(style.minHeight),
        parseFloat(style.rowGap),
      );
      setPageSize(size);
    }
    measure(area);
    const observer = new ResizeObserver(() => measure(area));
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  const problemsQuery = useQuery({
    queryKey: ["admin-problems", page, debouncedQuery, visibility, pageSize],
    queryFn: ({ signal }) =>
      listAdminProblems({ page, pageSize, query: debouncedQuery, visibility }, signal),
    enabled: canManageProblems && pageSize > 0,
  });

  useEffect(() => {
    const data = problemsQuery.data;
    if (!data || problemsQuery.isFetching) return;
    const maxPage = Math.max(1, data.totalPages);
    if (page > maxPage) {
      void navigate({
        search: (prev) => ({ ...prev, page: serializePageParam(maxPage) }),
        replace: true,
      });
    }
  }, [navigate, page, problemsQuery.data, problemsQuery.isFetching]);

  if (!canManageProblems) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  const data = problemsQuery.data;

  return (
    <div className="admin-problems-library flex h-full flex-col gap-4">
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">出题后台</h1>
        <Button asChild size="sm">
          <Link to="/admin/problems/new">
            <Plus className="size-4" aria-hidden="true" />
            新建题目
          </Link>
        </Button>
      </div>

      <Card className="flex min-h-0 flex-1 flex-col">
        <CardHeader className="shrink-0 space-y-3 p-4 pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  if (page !== 1) setPage(1, true);
                }}
                placeholder="按题号、标题或 slug 搜索"
                aria-label="搜索后台题目"
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {visibilityOptions.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={visibility === option.value ? "default" : "outline"}
                  onClick={() => {
                    setVisibility(option.value);
                    if (page !== 1) setPage(1, true);
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex min-h-0 flex-1 flex-col p-4 pt-0">
          <div
            ref={listArea}
            className="flex min-h-[var(--row-height)] flex-1 flex-col gap-2 overflow-y-auto [--row-height:6.5rem] sm:[--row-height:4.25rem]"
          >
            {problemsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">加载中…</p>
            ) : problemsQuery.isError ? (
              <p className="text-sm text-destructive">
                {problemsQuery.error instanceof Error
                  ? problemsQuery.error.message
                  : "加载题目列表失败"}
              </p>
            ) : !data || data.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">暂无符合条件的题目</p>
            ) : (
              <div className="flex flex-col gap-2">
                {data.items.map((item) => (
                  <Link
                    key={item.id}
                    to="/admin/problems/$id"
                    params={{ id: String(item.id) }}
                    data-testid="admin-problem-row"
                    className="flex flex-col gap-1.5 rounded-lg border border-border/70 bg-card/40 p-2.5 transition-colors hover:border-primary/40 hover:bg-card/80 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {item.code}
                        </Badge>
                        <VisibilityBadge visibility={item.visibility} />
                        <DifficultyBadge difficulty={item.difficulty} />
                        <span className="truncate text-sm font-medium">{item.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="font-mono">/{item.slug}</span>
                        <span>·</span>
                        <span>题面 v{item.activeVersionNum || 1}</span>
                        <span>·</span>
                        <span>
                          {item.activeTestsetId
                            ? `测试集 v${item.activeTestsetVersionNum}（${item.activeTestsetCaseCount} 点）`
                            : "尚未激活测试集"}
                        </span>
                        <span>·</span>
                        <span>
                          {item.timeLimitMs} ms / {item.memoryLimitMb} MiB
                        </span>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" asChild className="shrink-0">
                      <span>进入工作台</span>
                    </Button>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="h-8 shrink-0">
        <Pagination
          page={data?.page ?? 1}
          totalPages={data?.totalPages ?? 1}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
