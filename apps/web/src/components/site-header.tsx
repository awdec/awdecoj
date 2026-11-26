import { Link, useNavigate } from "@tanstack/react-router";
import { Braces, LogOut, User } from "lucide-react";

import { ApiStatus } from "@/components/api-status";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  const { user, isAdmin, canManageProblems, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    void navigate({ to: "/login" });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-4 sm:gap-8">
          <Link to="/problems" className="group flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary shadow-[0_0_28px_-10px_var(--primary)] transition-colors group-hover:bg-primary/15">
              <Braces className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-sm font-semibold tracking-tight">Modern OJ</span>
              <span className="mt-1 text-[10px] tracking-[0.22em] text-muted-foreground uppercase">
                Judge System
              </span>
            </span>
          </Link>

          {user && (
            <nav className="flex items-center gap-1" aria-label="主导航">
              <Link
                to="/problems"
                className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                activeProps={{ className: "bg-accent text-foreground" }}
              >
                题库
              </Link>
              <Link
                to="/submissions"
                className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                activeProps={{ className: "bg-accent text-foreground" }}
              >
                提交记录
              </Link>
              {canManageProblems && (
                <>
                  <Link
                    to="/admin/problems"
                    className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                    activeProps={{ className: "bg-accent text-foreground" }}
                  >
                    出题后台
                  </Link>
                  <Link
                    to="/admin/rejudge"
                    className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                    activeProps={{ className: "bg-accent text-foreground" }}
                  >
                    重判中心
                  </Link>
                  <Link
                    to="/admin/system"
                    className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                    activeProps={{ className: "bg-accent text-foreground" }}
                  >
                    队列监控
                  </Link>
                </>
              )}
              {isAdmin && (
                <Link
                  to="/admin/invitations"
                  className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                  activeProps={{ className: "bg-accent text-foreground" }}
                >
                  邀请码
                </Link>
              )}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ApiStatus />
          <ThemeToggle />
          {user ? (
            <div className="flex items-center gap-2">
              <Button asChild variant="ghost" size="sm" className="gap-1.5">
                <Link to="/users/$username" params={{ username: user.username }}>
                  <User className="size-4" />
                  <span className="hidden sm:inline">{user.displayName}</span>
                </Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={handleLogout} title="登出">
                <LogOut className="size-4" />
              </Button>
            </div>
          ) : (
            <Button asChild variant="ghost" size="sm">
              <Link to="/login">登录</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
