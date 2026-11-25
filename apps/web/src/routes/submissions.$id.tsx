import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Inbox } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/submissions/$id")({
  component: SubmissionPage,
});

function SubmissionPage() {
  const { id } = Route.useParams();

  return (
    <div className="animate-rise mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/problems">
            <ArrowLeft aria-hidden="true" />
            返回题库
          </Link>
        </Button>
        <Badge variant="outline">结果页骨架 · D2/D3 接入真实数据</Badge>
      </div>

      <div className="space-y-2">
        <p className="font-mono text-xs tracking-[0.18em] text-muted-foreground uppercase">
          submission / {id}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">判题结果</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          仅当前匿名会话可以读取该提交。状态从 PENDING 进入 JUDGING，最终给出
          verdict、通过测试点数、时间与内存峰值。
        </p>
      </div>

      <Card>
        <CardHeader className="border-b border-border/60">
          <CardTitle>暂无真实提交数据</CardTitle>
          <CardDescription>
            D2 完成提交持久化、D3 接入真实判题后，这里会展示完整的判题生命周期。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Inbox className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium">尚未产生真实判题结果</p>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                V0.1 不允许用硬编码假 verdict 占位。此处只会在真实 Worker 完成判题后显示数据。
              </p>
            </div>
            <Button variant="outline" size="sm" asChild className="mt-2">
              <Link to="/problems">去题库看看</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-4">
        {["Verdict", "通过测试点", "耗时", "内存"].map((label) => (
          <div key={label} className="rounded-xl border border-border/70 bg-card/60 p-4">
            <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</p>
            <p className="mt-1 font-mono text-sm text-muted-foreground">—</p>
          </div>
        ))}
      </div>
    </div>
  );
}
