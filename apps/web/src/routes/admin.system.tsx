import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Activity, Database, Layers, RefreshCw } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAdminQueueOverview } from "@/features/admin-problems/api";
import { useAuth } from "@/features/auth/use-auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/system")({
  component: AdminSystemPage,
});

function AdminSystemPage() {
  const { canManageProblems } = useAuth();

  const overviewQuery = useQuery({
    queryKey: ["admin-queue-overview"],
    queryFn: ({ signal }) => getAdminQueueOverview(signal),
    enabled: canManageProblems,
    refetchInterval: 3000,
  });

  const [refreshSpin, setRefreshSpin] = useState(false);

  // Local APIs can respond in milliseconds; keep the spin visible long enough to perceive.
  async function handleRefresh() {
    if (refreshSpin) return;
    setRefreshSpin(true);
    const started = Date.now();
    try {
      await overviewQuery.refetch();
    } finally {
      const elapsed = Date.now() - started;
      setTimeout(() => setRefreshSpin(false), Math.max(0, 500 - elapsed));
    }
  }

  if (!canManageProblems) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  const data = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">队列健康监控</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            实时观察 Outbox 积压、三级 Redis Streams 分流深度及 PostgreSQL 权威队列水位。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/rejudge">前往重判中心</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshSpin}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw
              className={cn("size-3.5", refreshSpin && "animate-spin")}
              aria-hidden="true"
            />
            刷新
          </Button>
        </div>
      </div>

      {overviewQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">加载监控数据…</p>
      ) : overviewQuery.isError || !data ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {overviewQuery.error instanceof Error ? overviewQuery.error.message : "加载队列概览失败"}
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              title="Outbox 未发布积压"
              value={String(data.outboxUnpublished)}
              hint={
                data.redisAvailable
                  ? "outbox_events WHERE published_at IS NULL"
                  : "未启用或不可用：提交直接由数据库轮询认领"
              }
            />
            <MetricCard
              title="过期租约待恢复"
              value={String(data.expiredLeases)}
              hint="lease_until < now() 的活跃提交"
            />
            <MetricCard
              title="实时优先级活跃任务"
              value={String(data.priorityCounts.realtime)}
              hint={`contest=${data.priorityCounts.contest} / rejudge=${data.priorityCounts.rejudge}`}
            />
            <MetricCard
              title="Redis Streams 状态"
              value={data.redisAvailable ? "ONLINE" : "FALLBACK"}
              hint={
                data.redisAvailable
                  ? "分级 Streams 与消费者组在线"
                  : "Redis 不可用，Worker 已启用 DB 回退"
              }
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Layers className="size-4 text-primary" aria-hidden="true" />
                  Redis Streams 三级分流
                </CardTitle>
                <CardDescription>按 contest &gt; realtime &gt; rejudge 权重调度。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.streams.map((stream) => (
                  <div
                    key={stream.stream}
                    className="flex items-center justify-between rounded-lg border border-border/70 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-mono font-semibold">{stream.stream}</p>
                      <p className="text-muted-foreground">消费组：judge-workers</p>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span>长度 {stream.length}</span>
                      <Badge variant={stream.pending > 0 ? "warning" : "secondary"}>
                        待确认 {stream.pending}
                      </Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="size-4 text-primary" aria-hidden="true" />
                  PostgreSQL 提交状态分布
                </CardTitle>
                <CardDescription>权威提交表实时计数（自动每 3 秒采样）。</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <StatusCell label="排队 PENDING" count={data.statusCounts.pending} />
                <StatusCell label="编译 COMPILING" count={data.statusCounts.compiling} />
                <StatusCell label="运行 RUNNING" count={data.statusCounts.running} />
                <StatusCell label="判题 JUDGING" count={data.statusCounts.judging} />
                <StatusCell label="完成 FINISHED" count={data.statusCounts.finished} />
                <StatusCell label="取消 CANCELLED" count={data.statusCounts.cancelled} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-4 text-primary" aria-hidden="true" />
                近期重判批次（最新 5 条）
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.recentBatches.length === 0 ? (
                <p className="text-sm text-muted-foreground">暂无重判批次</p>
              ) : (
                <div className="space-y-2">
                  {data.recentBatches.map((batch) => (
                    <div
                      key={batch.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-4 py-2.5 text-xs"
                    >
                      <span className="font-mono">
                        {batch.problemCode} · {batch.problemTitle}
                      </span>
                      <div className="flex items-center gap-3 font-mono">
                        <span>
                          {batch.completedCount}/{batch.totalCount}
                        </span>
                        <Badge variant="outline">{batch.status}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function MetricCard({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="text-xs">{title}</CardDescription>
        <CardTitle className="font-mono text-2xl">{value}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function StatusCell({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-lg font-semibold">{count}</p>
    </div>
  );
}
