import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Code2, FileText, Play, Send } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/problems/$slug")({
  component: ProblemPage,
});

function ProblemPage() {
  const { slug } = Route.useParams();

  return (
    <div className="animate-rise space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/problems">
            <ArrowLeft aria-hidden="true" />
            返回题库
          </Link>
        </Button>
        <Badge variant="outline">题目页布局骨架 · D1 接入编辑器</Badge>
      </div>

      <div className="space-y-2">
        <p className="font-mono text-xs tracking-[0.18em] text-muted-foreground uppercase">
          problem / {slug}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">题目详情</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          D2 将按 slug 从公开 API
          读取题面、限制与公开样例。隐藏测试点永远不会出现在此页面或任何公开响应中。
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="min-h-[520px]">
          <CardHeader className="border-b border-border/60">
            <div className="flex items-center gap-2">
              <FileText className="size-4 text-primary" aria-hidden="true" />
              <CardTitle>题面</CardTitle>
            </div>
            <CardDescription>Markdown + KaTeX · 输入输出格式 · 样例 · 限制</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <Section title="题目描述">
              <div className="space-y-2">
                <div className="h-3 w-full rounded bg-muted" />
                <div className="h-3 w-11/12 rounded bg-muted" />
                <div className="h-3 w-4/5 rounded bg-muted" />
              </div>
            </Section>
            <Section title="输入格式">
              <div className="space-y-2">
                <div className="h-3 w-10/12 rounded bg-muted" />
                <div className="h-3 w-3/5 rounded bg-muted" />
              </div>
            </Section>
            <Section title="样例">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="mb-2 text-xs text-muted-foreground">输入</p>
                  <pre className="font-mono text-xs text-muted-foreground">样例将在 D2 接入</pre>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="mb-2 text-xs text-muted-foreground">输出</p>
                  <pre className="font-mono text-xs text-muted-foreground">样例将在 D2 接入</pre>
                </div>
              </div>
            </Section>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border/60 bg-muted/20 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Code2 className="size-4 text-primary" aria-hidden="true" />
                C++20
              </div>
              <span className="rounded-md border border-border/70 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                CodeMirror 6 · 懒加载
              </span>
            </div>
            <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 border-b border-border/60 bg-[oklch(0.14_0.02_258)] p-6 text-center">
              <span className="flex size-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                <Code2 className="size-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">编辑器将在 D1 接入</p>
                <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                  按路由懒加载 CodeMirror 6，支持 C++20 高亮、字号、明暗主题与本地草稿。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled title="D1 接入编辑器后启用">
                  <Play aria-hidden="true" />
                  运行样例
                </Button>
                <Button size="sm" disabled title="D1 接入编辑器后启用">
                  <Send aria-hidden="true" />
                  提交代码
                </Button>
              </div>
              <span className="text-xs text-muted-foreground">提交将返回 202 与 submission ID</span>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">判题结果</CardTitle>
              <CardDescription>提交后以短轮询展示真实状态与资源摘要。</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {["Verdict", "通过测试点", "耗时", "内存"].map((label) => (
                  <div key={label} className="rounded-lg border border-border/70 bg-muted/20 p-3">
                    <p className="text-[10px] tracking-wide text-muted-foreground uppercase">
                      {label}
                    </p>
                    <p className="mt-1 font-mono text-sm text-muted-foreground">—</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}
