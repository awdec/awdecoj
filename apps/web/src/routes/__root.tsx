import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});

function RootLayout() {
  return (
    <TooltipProvider delayDuration={200}>
      <div className="relative flex min-h-dvh flex-col">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
        >
          跳到主要内容
        </a>
        <div
          aria-hidden="true"
          className="ambient-glow pointer-events-none fixed inset-x-0 top-0 h-[420px]"
        />
        <SiteHeader />
        <main
          id="main-content"
          className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14"
        >
          <Outlet />
        </main>
        <footer className="relative z-10 border-t border-border/60">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>Modern OJ · Demo V0.1 · 题库、编辑器与真实判题闭环</span>
            <span className="font-mono tracking-tight">React · Go · PostgreSQL · go-judge</span>
          </div>
        </footer>
      </div>
    </TooltipProvider>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
      <p className="font-mono text-sm text-primary">404</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">页面不存在</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        你访问的地址不在 Demo V0.1 的路由范围内。
      </p>
      <Button asChild className="mt-6">
        <Link to="/problems">返回题库</Link>
      </Button>
    </div>
  );
}

function RootError({ error, reset }: { error: unknown; reset: () => void }) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string" && error
        ? error
        : "发生了未预期的错误。";

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-destructive/12 text-destructive">
        <TriangleAlert className="size-5" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">页面渲染失败</h1>
      <p className="mt-2 max-w-md text-sm break-words text-muted-foreground">{message}</p>
      <Button className="mt-6" onClick={reset}>
        重试
      </Button>
    </div>
  );
}
