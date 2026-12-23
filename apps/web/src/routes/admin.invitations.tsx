import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";

import { listInvitations, createInvitation, updateInvitation } from "@/lib/auth";
import { sanitizePlainText } from "@/lib/sanitize";
import { useAuth } from "@/features/auth/use-auth";
import { fitPageSize } from "@/features/problems/page-size";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";

export const Route = createFileRoute("/admin/invitations")({
  component: AdminInvitationsPage,
});

function AdminInvitationsPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [maxUses, setMaxUses] = useState(1);
  const [page, setPage] = useState(1);
  const listArea = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(0);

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
    }
    measure(area);
    const observer = new ResizeObserver(() => measure(area));
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  // 窗口高度变化导致每页条数改变时重置到第 1 页，避免当前页超出总页数。
  const [prevPageSize, setPrevPageSize] = useState(pageSize);
  if (prevPageSize !== pageSize) {
    setPrevPageSize(pageSize);
    setPage(1);
  }

  const { data, isLoading } = useQuery({
    queryKey: ["admin-invitations", page, pageSize],
    queryFn: () => listInvitations(page, pageSize),
    enabled: isAdmin && pageSize > 0,
    placeholderData: keepPreviousData,
  });

  const createMutation = useMutation({
    mutationFn: () => createInvitation({ note, maxUses }),
    onSuccess: () => {
      setNote("");
      setMaxUses(1);
      setPage(1);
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
            className="flex min-h-[var(--row-height)] flex-1 flex-col gap-2 overflow-hidden [--row-height:6.75rem] sm:[--row-height:4.25rem]"
            aria-busy={data ? undefined : true}
          >
            {isLoading || !data ? (
              <p className="text-sm text-muted-foreground">加载中…</p>
            ) : !data.items.length ? (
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
          page={page}
          totalPages={data?.totalPages ?? 1}
          onPageChange={setPage}
          className="max-sm:gap-0.5 max-sm:[&_button]:size-7"
        />
      </div>
    </div>
  );
}
