import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Circle,
  Cpu,
  Database,
  FlaskConical,
  ShieldCheck,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problems/")({
  component: ProblemsPage,
});

type MilestoneState = "done" | "active" | "todo";

const milestones: ReadonlyArray<{
  id: string;
  title: string;
  detail: string;
  state: MilestoneState;
}> = [
  {
    id: "D0",
    title: "工程脚手架",
    detail: "Monorepo、API、Web、Compose、CI",
    state: "done",
  },
  {
    id: "D1",
    title: "题库与编辑器",
    detail: "设计系统、CodeMirror、草稿保存",
    state: "active",
  },
  {
    id: "D2",
    title: "真实 API 与数据库",
    detail: "迁移、种子题、匿名会话",
    state: "todo",
  },
  {
    id: "D3",
    title: "真实判题",
    detail: "go-judge、测试点、租约恢复",
    state: "todo",
  },
  {
    id: "D4",
    title: "端到端验收",
    detail: "轮询、限流、Playwright、发布验证",
    state: "todo",
  },
];

const features = [
  {
    icon: FlaskConical,
    title: "真判题，不模拟",
    description:
      "独立 Worker 通过 go-judge 隔离编译并逐测试点运行 C++20，verdict 来自真实执行结果。",
  },
  {
    icon: Database,
    title: "队列可恢复",
    description: "PostgreSQL 原子认领 + 租约 + 重试，服务重启后不会丢任务，也不会无限重复执行。",
  },
  {
    icon: ShieldCheck,
    title: "默认隔离",
    description: "API 永不执行用户代码；隐藏测试点不进入公开响应；匿名会话只能读取自己的提交。",
  },
] as const;

function ProblemsPage() {
  return (
    <div className="animate-rise space-y-12">
      <section className="grid gap-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-end">
        <div className="space-y-6">
          <Badge variant="outline" className="gap-2 border-primary/25 bg-primary/5 text-primary">
            <span className="size-1.5 rounded-full bg-primary" />
            D0 · 工程脚手架已就绪
          </Badge>

          <div className="space-y-4">
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              把每一次提交，
              <span className="text-muted-foreground">交给真实沙箱。</span>
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
              Modern OJ Demo V0.1 是一个可运行、可复现、真实判题的在线判题站。当前已完成工程骨架与
              API 连通，题库、编辑器和判题链路将按 D1–D4 依次落地。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link to="/problems/$slug" params={{ slug: "a-plus-b" }}>
                查看题目页骨架
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a href="/api/v1/healthz" target="_blank" rel="noreferrer">
                检查 API 健康状态
              </a>
            </Button>
          </div>
        </div>

        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border/60 bg-muted/20">
            <div className="flex items-center justify-between gap-4">
              <CardTitle>实施进度</CardTitle>
              <Badge variant="secondary" className="font-mono">
                V0.1
              </Badge>
            </div>
            <CardDescription>范围已锁定，按验收门槛推进。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {milestones.map((milestone) => (
              <div key={milestone.id} className="flex items-start gap-3">
                <StateIcon state={milestone.state} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p
                      className={cn(
                        "text-sm font-medium",
                        milestone.state === "todo" && "text-muted-foreground",
                      )}
                    >
                      {milestone.title}
                    </p>
                    <span className="font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
                      {milestone.id}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{milestone.detail}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {features.map((feature, index) => (
          <Card
            key={feature.title}
            className="animate-rise bg-card/60"
            style={{ animationDelay: `${index * 70}ms` }}
          >
            <CardHeader>
              <span className="mb-1 flex size-9 items-center justify-center rounded-lg border border-primary/20 bg-primary/8 text-primary">
                <feature.icon className="size-4" aria-hidden="true" />
              </span>
              <CardTitle className="text-sm">{feature.title}</CardTitle>
              <CardDescription>{feature.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-dashed border-border bg-card/40 p-5 sm:flex-row sm:items-start">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/12 text-warning">
          <Cpu className="size-4" aria-hidden="true" />
        </span>
        <div className="space-y-1 text-sm">
          <p className="font-medium">下一步：D1 题库与编辑器</p>
          <p className="leading-relaxed text-muted-foreground">
            题库列表、搜索筛选、题目详情与 CodeMirror 编辑器将在这里落地。当前页面用于验证 D0
            脚手架、文件路由与 API 连接；在 D2 接入真实数据前不会展示伪造题目。
          </p>
        </div>
        <Boxes
          className="ml-auto hidden size-5 text-muted-foreground sm:block"
          aria-hidden="true"
        />
      </section>
    </div>
  );
}

function StateIcon({ state }: { state: MilestoneState }) {
  if (state === "done") {
    return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="已完成" />;
  }
  if (state === "active") {
    return (
      <span className="mt-1 flex size-4 shrink-0 items-center justify-center" aria-label="进行中">
        <span className="size-2 rounded-full bg-primary shadow-[0_0_10px_var(--primary)]" />
      </span>
    );
  }
  return <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/40" aria-label="未开始" />;
}
