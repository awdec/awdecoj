import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, LoaderCircle, RefreshCw, RotateCcw, Ban } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { parsePageParam, serializePageParam } from "@/lib/pagination-search";
import { cn } from "@/lib/utils";
import {
  cancelAdminSubmission,
  listAdminProblems,
  listAdminRejudgeBatches,
  rejudgeAdminProblem,
  rejudgeAdminSubmission,
} from "@/features/admin-problems/api";
import { AttemptsDrawer } from "@/features/admin-problems/attempts-drawer";
import type { AdminProblemListItem, RejudgeBatchStatus } from "@/features/admin-problems/types";
import { useAuth } from "@/features/auth/use-auth";

export const Route = createFileRoute("/admin/rejudge")({
  validateSearch: (search: Record<string, unknown>): { page?: number } => ({
    page: serializePageParam(parsePageParam(search.page)),
  }),
  component: AdminRejudgePage,
});

const batchStatusVariant: Record<
  RejudgeBatchStatus,
  "secondary" | "default" | "success" | "warning"
> = {
  PENDING: "warning",
  RUNNING: "default",
  FINISHED: "success",
  CANCELLED: "secondary",
};

function AdminRejudgePage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const batchPage = search.page ?? 1;
  const { canManageProblems } = useAuth();
  const queryClient = useQueryClient();

  const [selectedProblemId, setSelectedProblemId] = useState<string>("");
  const [submissionIdInput, setSubmissionIdInput] = useState<string>("");
  const [drawerSubmissionId, setDrawerSubmissionId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"problem-rejudge" | "cancel" | null>(null);
  const [refreshSpin, setRefreshSpin] = useState(false);

  function setBatchPage(next: number) {
    void navigate({
      search: (prev) => ({ ...prev, page: serializePageParam(Math.max(1, next)) }),
    });
  }

  // Local APIs can respond in milliseconds; keep the spin visible long enough to perceive.
  async function handleBatchRefresh() {
    if (refreshSpin) return;
    setRefreshSpin(true);
    const started = Date.now();
    try {
      await batchesQuery.refetch();
    } finally {
      const elapsed = Date.now() - started;
      setTimeout(() => setRefreshSpin(false), Math.max(0, 500 - elapsed));
    }
  }

  // Every problem must be reachable here: a single page would silently hide all but the first 50.
  const problemsQuery = useQuery({
    queryKey: ["admin-problems", "rejudge-targets"],
    queryFn: async ({ signal }) => {
      const items: AdminProblemListItem[] = [];
      let page = 1;
      let totalPages: number;
      do {
        const res = await listAdminProblems({ page, pageSize: 50 }, signal);
        items.push(...res.items);
        totalPages = res.totalPages;
        page += 1;
      } while (page <= totalPages && page <= 40);
      return items;
    },
    enabled: canManageProblems,
  });

  const batchesQuery = useQuery({
    queryKey: ["admin-rejudge-batches", batchPage],
    queryFn: ({ signal }) => listAdminRejudgeBatches(batchPage, 15, signal),
    enabled: canManageProblems,
    refetchInterval: (query) => {
      const hasActive = query.state.data?.items.some(
        (b) => b.status === "PENDING" || b.status === "RUNNING",
      );
      return hasActive ? 1500 : false;
    },
  });

  useEffect(() => {
    const data = batchesQuery.data;
    if (!data || batchesQuery.isFetching) return;
    const maxPage = Math.max(1, data.totalPages);
    if (batchPage > maxPage) {
      void navigate({
        search: (prev) => ({ ...prev, page: serializePageParam(maxPage) }),
        replace: true,
      });
    }
  }, [batchPage, batchesQuery.data, batchesQuery.isFetching, navigate]);

  const problemItems = problemsQuery.data ?? [];
  const effectiveProblemId = selectedProblemId || String(problemItems[0]?.id ?? "");

  const problemRejudgeMutation = useMutation({
    mutationFn: () => rejudgeAdminProblem(Number(effectiveProblemId)),
    onSuccess: async (batch) => {
      setNotice(`已发起整题重判批次 ${batch.id.slice(0, 8)}（共 ${batch.totalCount} 条提交）`);
      await queryClient.invalidateQueries({ queryKey: ["admin-rejudge-batches"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-queue-overview"] });
    },
  });

  const singleRejudgeMutation = useMutation({
    mutationFn: () => rejudgeAdminSubmission(submissionIdInput.trim()),
    onSuccess: async (res) => {
      setNotice(`提交 ${res.submissionId.slice(0, 8)} 已按 ${res.queuePriority} 优先级重新入队`);
      await queryClient.invalidateQueries({ queryKey: ["admin-queue-overview"] });
      await queryClient.invalidateQueries({
        queryKey: ["admin-submission-attempts", res.submissionId],
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelAdminSubmission(submissionIdInput.trim()),
    onSuccess: async (res) => {
      setNotice(`提交 ${res.id.slice(0, 8)} 已取消（状态：${res.status}）`);
      await queryClient.invalidateQueries({ queryKey: ["admin-rejudge-batches"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-queue-overview"] });
    },
  });

  if (!canManageProblems) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  const errorMsg =
    (problemRejudgeMutation.error instanceof Error ? problemRejudgeMutation.error.message : null) ??
    (singleRejudgeMutation.error instanceof Error ? singleRejudgeMutation.error.message : null) ??
    (cancelMutation.error instanceof Error ? cancelMutation.error.message : null);

  const trimmedSubId = submissionIdInput.trim();
  const batchesData = batchesQuery.data;
  const selectedProblem = problemItems.find((p) => String(p.id) === effectiveProblemId);
  const selectedProblemLabel = selectedProblem
    ? `${selectedProblem.code} · ${selectedProblem.title}`
    : "所选题目";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">重判中心</h1>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to="/admin/system">查看队列监控</Link>
        </Button>
      </div>

      {errorMsg ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">整题批量重判</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rejudge-problem-select">目标题目</Label>
              <select
                id="rejudge-problem-select"
                value={effectiveProblemId}
                onChange={(e) => setSelectedProblemId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {problemItems.length === 0 ? (
                  <option value="">暂无可用题目</option>
                ) : (
                  problemItems.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.code} · {p.title}（测试集 v{p.activeTestsetVersionNum || 0}）
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                disabled={!effectiveProblemId || problemRejudgeMutation.isPending}
                onClick={() => {
                  setNotice(null);
                  setConfirmAction("problem-rejudge");
                }}
              >
                {problemRejudgeMutation.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="size-4" aria-hidden="true" />
                )}
                触发整题重判
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">单条提交操作与历史对比</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rejudge-submission-id">提交 ID（UUID）</Label>
              <Input
                id="rejudge-submission-id"
                value={submissionIdInput}
                onChange={(e) => setSubmissionIdInput(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!trimmedSubId}
                onClick={() => {
                  setDrawerSubmissionId(trimmedSubId);
                  setDrawerOpen(true);
                }}
              >
                <History className="size-3.5" aria-hidden="true" />
                历次对比
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={!trimmedSubId || cancelMutation.isPending}
                onClick={() => {
                  setNotice(null);
                  setConfirmAction("cancel");
                }}
              >
                <Ban className="size-3.5" aria-hidden="true" />
                取消排队
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!trimmedSubId || singleRejudgeMutation.isPending}
                onClick={() => {
                  setNotice(null);
                  singleRejudgeMutation.mutate();
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                重判该提交
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">重判批次列表</CardTitle>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={refreshSpin}
            onClick={() => void handleBatchRefresh()}
          >
            <RefreshCw
              className={cn("size-3.5", refreshSpin && "animate-spin")}
              aria-hidden="true"
            />
            刷新
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {batchesQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">正在加载批次列表…</p>
          ) : batchesQuery.isError ? (
            <p className="text-sm text-destructive">
              {batchesQuery.error instanceof Error ? batchesQuery.error.message : "加载失败"}
            </p>
          ) : !batchesData || batchesData.items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">暂无重判批次</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border/60 text-muted-foreground">
                      <th className="py-2 pr-3">批次 ID</th>
                      <th className="py-2 pr-3">题目</th>
                      <th className="py-2 pr-3">进度</th>
                      <th className="py-2 pr-3">状态</th>
                      <th className="py-2">创建时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchesData.items.map((batch) => (
                      <tr key={batch.id} className="border-b border-border/40">
                        <td className="py-2.5 pr-3 font-mono">{batch.id.slice(0, 8)}</td>
                        <td className="py-2.5 pr-3">
                          {batch.problemId ? (
                            <Link
                              to="/admin/problems/$id"
                              params={{ id: String(batch.problemId) }}
                              className="text-primary hover:underline"
                            >
                              {batch.problemCode} · {batch.problemTitle}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">
                          {batch.completedCount}/{batch.totalCount}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={batchStatusVariant[batch.status]}>{batch.status}</Badge>
                        </td>
                        <td className="py-2.5 text-muted-foreground">
                          {new Date(batch.createdAt).toLocaleString("zh-CN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {batchesData.totalPages > 1 ? (
                <Pagination
                  page={batchesData.page}
                  totalPages={batchesData.totalPages}
                  onPageChange={setBatchPage}
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        title={confirmAction === "problem-rejudge" ? "确认对整题重判？" : "确认取消该提交？"}
        description={
          confirmAction === "problem-rejudge"
            ? `将把「${selectedProblemLabel}」的全部未取消提交重新入队并重跑，旧结论保留在评测历史中，题目完成态会随结果变化。此操作不能撤销。`
            : `提交 ${trimmedSubId} 将被移出判题队列并标记为已取消；如需再次评测只能手动触发重判。`
        }
        confirmLabel={confirmAction === "problem-rejudge" ? "开始重判" : "取消该提交"}
        destructive
        onConfirm={() => {
          if (confirmAction === "problem-rejudge") problemRejudgeMutation.mutate();
          else if (confirmAction === "cancel") cancelMutation.mutate();
        }}
      />

      <AttemptsDrawer
        submissionId={drawerSubmissionId}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  );
}
