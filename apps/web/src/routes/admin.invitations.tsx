import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { listInvitations, createInvitation, updateInvitation } from "@/lib/auth";
import { sanitizePlainText } from "@/lib/sanitize";
import { useAuth } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/admin/invitations")({
  component: AdminInvitationsPage,
});

function AdminInvitationsPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [maxUses, setMaxUses] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-invitations"],
    queryFn: () => listInvitations(),
    enabled: isAdmin,
  });

  const createMutation = useMutation({
    mutationFn: () => createInvitation({ note, maxUses }),
    onSuccess: () => {
      setNote("");
      setMaxUses(1);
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">邀请码管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">创建、查看与停用注册邀请码</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>创建邀请码</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="note">备注</Label>
            <Input
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如 2026 秋季新生训练"
            />
          </div>
          <div className="w-full space-y-2 sm:w-32">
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

      <Card>
        <CardHeader>
          <CardTitle>邀请码列表</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">加载中…</p>
          ) : !data?.items.length ? (
            <p className="text-sm text-muted-foreground">暂无邀请码</p>
          ) : (
            <div className="space-y-2">
              {data.items.map((inv) => (
                <div
                  key={inv.id}
                  data-testid="invitation-row"
                  className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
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
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
