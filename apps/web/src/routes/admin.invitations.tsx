import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { listInvitations, createInvitation, updateInvitation } from "@/lib/auth";
import { parsePageParam, serializePageParam } from "@/lib/pagination-search";
import { sanitizePlainText } from "@/lib/sanitize";
import { useAuth } from "@/features/auth/use-auth";
import { fitPageSize, pageForOffset } from "@/features/problems/page-size";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";

export const Route = createFileRoute("/admin/invitations")({
  validateSearch: (search: Record<string, unknown>): { page?: number } => ({
    page: serializePageParam(parsePageParam(search.page)),
  }),
  component: AdminInvitationsPage,
});

function AdminInvitationsPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const page = search.page ?? 1;
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [maxUses, setMaxUses] = useState(1);
  const listArea = useRef<HTMLDivElement>(null);
  const prevPageSizeRef = useRef(0);
  const currentPageRef = useRef(page);
  const [pageSize, setPageSize] = useState(0);

  useEffect(() => {
    currentPageRef.current = page;
  }, [page]);

  function setPage(next: number, replace = false) {
    void navigate({
      search: (prev) => ({ ...prev, page: serializePageParam(Math.max(1, next)) }),
      replace,
    });
  }

  // 根据剩余可视高度自适应每页条数，避免页面或列表出现纵向滚动条。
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
      // 仅在窗口高度变化导致每页条数改变时按当前首条偏移重算页码，避免轻微高度波动把用户踢回第 1 页。
      if (prevPageSizeRef.current > 0 && prevPageSizeRef.current !== size) {
        const activePage = currentPageRef.current;
        if (activePage > 1) {
          const nextPage = Math.max(
            1,
            pageForOffset((activePage - 1) * prevPageSizeRef.current, size),
          );
          if (nextPage !== activePage) {
            void navigate({
              search: (prev) => ({ ...prev, page: serializePageParam(nextPage) }),
              replace: true,
            });
          }
        }
      }
      prevPageSizeRef.current = size;
    }
    measure(area);
    const observer = new ResizeObserver(() => measure(area));
    observer.observe(area);
    return () => observer.disconnect();
  }, [navigate]);

  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: ["admin-invitations", page, pageSize],
    queryFn: () => listInvitations(page, pageSize),
    enabled: isAdmin && pageSize > 0,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (!data || isPlaceholderData || isFetching) return;
    const maxPage = Math.max(1, data.totalPages);
    if (page > maxPage) {
      void navigate({
        search: (prev) => ({ ...prev, page: serializePageParam(maxPage) }),
        replace: true,
      });
    }
  }, [data, isFetching, isPlaceholderData, navigate, page]);

  const createMutation = useMutation({
    mutationFn: () => createInvitation({ note, maxUses }),
    onSuccess: () => {
      setNote("");
      setMaxUses(1);
      if (page !== 1) setPage(1, true);
      void queryClient.invalidateQueries({ queryKey: ["admin-invitations"] });
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => updateInvitation(id, { disabled: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-invitations"] });
    },
  });

  if (!isAdmin) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  return (
    <div className="admin-invitations-library flex h-full flex-col gap-4">
      <div className="shrink-0">
        <h1 className="text-2xl font-semibold">邀请码管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">创建、查看与停用注册邀请码</p>
      </div>

      <Card className="shrink-0">
        <CardHeader className="p-4 pb-2">
          <CardTitle>创建邀请码</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-4 pt-0 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="note">备注</Label>
            <Input
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如 2026 秋季新生训练"
            />
          </div>
          <div className="w-full space-y-1.5 sm:w-32">
            <Label htmlFor="maxUses">可用次数</Label>
            <Input
              id="maxUses"
              type="number"
              min={0}
              value={maxUses}
              onChange={(e) => setMaxUses(Number(e.target.value))}
            />
          </div>
          <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
            {createMutation.isPending ? "创建中…" : "创建"}
          </Button>
        </CardContent>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col">
        <CardHeader className="shrink-0 flex-row items-center justify-between p-4 pb-3">
          <CardTitle>邀请码列表</CardTitle>
          {data ? <span className="text-xs text-muted-foreground">共 {data.total} 个</span> : null}
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col p-4 pt-0">
          <div
            ref={listArea}
            className="flex min-h-[var(--row-height)] flex-1 flex-col gap-2 overflow-y-auto [--row-height:6.75rem] sm:[--row-height:4.25rem]"
            aria-busy={isFetching && !data ? true : undefined}
          >
            {isLoading ? (
              <p className="text-sm text-muted-foreground">加载中…</p>
            ) : isError && !data ? (
              <div className="flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <p role="alert" className="text-destructive">
                  邀请码列表加载失败，请重试。
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    重试
                  </Button>
                  {page > 1 ? (
                    <Button variant="ghost" size="sm" onClick={() => setPage(1, true)}>
                      回到第 1 页
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : !data || !data.items.length ? (
              <p className="text-sm text-muted-foreground">暂无邀请码</p>
            ) : (
              data.items.slice(0, pageSize).map((inv) => (
                <div
                  key={inv.id}
                  data-testid="invitation-row"
                  className="flex shrink-0 flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-mono font-medium">{inv.code}</p>
                    <p className="text-xs text-muted-foreground">
                      {sanitizePlainText(inv.note) || "无备注"} · 已用 {inv.usedCount}/
                      {inv.maxUses === 0 ? "∞" : inv.maxUses}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inv.disabledAt ? (
                      <Badge variant="secondary">已停用</Badge>
                    ) : (
                      <Badge>有效</Badge>
                    )}
                    {!inv.disabledAt && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => disableMutation.mutate(inv.id)}
                        disabled={disableMutation.isPending}
                      >
                        停用
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex h-8 shrink-0 items-center justify-center">
        <Pagination
          page={data?.page ?? page}
          totalPages={data?.totalPages ?? 1}
          onPageChange={setPage}
          className="max-sm:gap-0.5 max-sm:[&_button]:size-7"
        />
      </div>
    </div>
  );
}
