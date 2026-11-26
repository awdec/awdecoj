import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { listAdminProblems } from "@/features/admin-problems/api";
import type { ProblemVisibility } from "@/features/admin-problems/types";
import { VisibilityBadge } from "@/features/admin-problems/visibility-badge";
import { useAuth } from "@/features/auth/use-auth";
import { DifficultyBadge } from "@/features/problems/difficulty-badge";
import { useDebouncedValue } from "@/lib/use-debounced-value";

export const Route = createFileRoute("/admin/problems/")({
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
  const { canManageProblems } = useAuth();
  const [queryText, setQueryText] = useState("");
  const debouncedQuery = useDebouncedValue(queryText, 250);
  const [visibility, setVisibility] = useState<"ALL" | ProblemVisibility>("ALL");
  const [page, setPage] = useState(1);

  const problemsQuery = useQuery({
    queryKey: ["admin-problems", page, debouncedQuery, visibility],
    queryFn: ({ signal }) =>
      listAdminProblems({ page, pageSize: 20, query: debouncedQuery, visibility }, signal),
    enabled: canManageProblems,
  });

  if (!canManageProblems) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  const data = problemsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">出题后台</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            管理草稿、题目版本、私有 ZIP 测试集、标程验题与发布可见性
          </p>
        </div>
        <Button asChild>
          <Link to="/admin/problems/new">
            <Plus className="size-4" aria-hidden="true" />
            新建题目
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <CardTitle className="text-base">题目列表</CardTitle>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setPage(1);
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
                    setPage(1);
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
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
            <>
              <div className="space-y-2.5">
                {data.items.map((item) => (
                  <Link
                    key={item.id}
                    to="/admin/problems/$id"
                    params={{ id: String(item.id) }}
                    data-testid="admin-problem-row"
                    className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card/40 p-4 transition-colors hover:border-primary/40 hover:bg-card/80 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {item.code}
                        </Badge>
                        <VisibilityBadge visibility={item.visibility} />
                        <DifficultyBadge difficulty={item.difficulty} />
                        <span className="font-mono text-xs text-muted-foreground">
                          /{item.slug}
                        </span>
                      </div>
                      <p className="truncate text-base font-medium">{item.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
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
                    <Button variant="outline" size="sm" asChild>
                      <span>进入工作台</span>
                    </Button>
                  </Link>
                ))}
              </div>

              {data.totalPages > 1 ? (
                <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
