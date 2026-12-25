import { createRootRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { CommandPalette } from "@/components/command-palette";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/features/auth/auth-context";
import { useAuth } from "@/features/auth/use-auth";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});

function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isProblemWorkspace = /^\/problems\/[^/]+\/?$/.test(pathname);

  return (
    <AuthProvider>
      <TooltipProvider delayDuration={200}>
        <div className="relative flex min-h-dvh flex-col has-[.problem-library]:h-dvh has-[.problem-library]:min-h-[520px] lg:has-[.home-dashboard]:h-dvh lg:has-[.home-dashboard]:min-h-[840px] has-[.admin-problems-library]:h-dvh has-[.admin-problems-library]:min-h-[460px] has-[.submissions-library]:h-dvh has-[.submissions-library]:min-h-[480px] has-[.admin-invitations-library]:h-dvh has-[.admin-invitations-library]:min-h-[480px] lg:has-[.problem-workspace]:h-dvh">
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
          <CommandPalette />
          <main
            id="main-content"
            className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14 has-[.problem-library]:min-h-0 has-[.problem-library]:py-4 has-[.home-dashboard]:py-4 lg:has-[.home-dashboard]:min-h-0 has-[.admin-problems-library]:min-h-0 has-[.admin-problems-library]:py-4 has-[.submissions-library]:min-h-0 has-[.submissions-library]:py-4 has-[.admin-invitations-library]:min-h-0 has-[.admin-invitations-library]:py-4 lg:has-[.problem-workspace]:min-h-0 lg:has-[.problem-workspace]:max-w-none lg:has-[.problem-workspace]:py-4"
          >
            <AuthGuard>
              <Outlet />
            </AuthGuard>
          </main>
          {isProblemWorkspace ? null : <SiteFooter />}
        </div>
      </TooltipProvider>
    </AuthProvider>
  );
}

const guestOnlyPaths = ["/login", "/register"];
const openPaths = ["/changelog", "/about"];

function matchesPath(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });

  useEffect(() => {
    if (isLoading) return;
    const isGuestOnly = matchesPath(location.pathname, guestOnlyPaths);
    const isOpen = matchesPath(location.pathname, openPaths);
    if (!user && !isGuestOnly && !isOpen) {
      void navigate({
        to: "/login",
        search: { redirect: location.pathname + location.searchStr },
      });
    }
    if (user && isGuestOnly) {
      void navigate({ to: "/problems", replace: true });
    }
  }, [user, isLoading, location.pathname, location.searchStr, navigate]);

  if (isLoading) {
    return <div className="py-12 text-center text-muted-foreground">加载中…</div>;
  }

  const isGuestOnly = matchesPath(location.pathname, guestOnlyPaths);
  const isOpen = matchesPath(location.pathname, openPaths);
  if (!user && !isGuestOnly && !isOpen) {
    return null;
  }

  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
      <p className="font-mono text-sm text-primary">404</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">页面不存在</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        请检查网址，或返回题库继续练习。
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
