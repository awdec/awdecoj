import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut, Search } from "lucide-react";

import logoUrl from "@/assets/modern-m.svg";
import { openCommandPalette } from "@/components/command-palette-items";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar } from "@/features/profile/avatar";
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
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4 xl:gap-8">
          <Link to="/" aria-label="Modern OJ" className="group flex shrink-0 items-center gap-2.5">
            <img src={logoUrl} alt="" className="size-9 rounded-xl" />
            <span className="hidden flex-col leading-none sm:flex">
              <span className="text-sm font-semibold tracking-tight">Modern OJ</span>
              <span className="mt-1 text-[10px] tracking-[0.22em] text-muted-foreground uppercase">
                Judge System
              </span>
            </span>
          </Link>

          {user && (
            <nav
              className="flex items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]"
              aria-label="主导航"
            >
              <Link
                to="/"
                className="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm"
                activeProps={{ className: "bg-accent text-foreground" }}
              >
                首页
              </Link>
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

        <div className="flex shrink-0 items-center gap-1 sm:gap-2 max-sm:[&_button]:px-2">
          {user && (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 font-normal text-muted-foreground"
              onClick={openCommandPalette}
              aria-label="打开命令面板"
              title="搜索与跳转（Ctrl/Cmd + K）"
            >
              <Search className="size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">搜索…</span>
              <kbd className="hidden rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] md:inline">
                Ctrl K
              </kbd>
            </Button>
          )}
          <ThemeToggle />
          {user ? (
            <div className="flex items-center gap-2">
              <Button asChild variant="ghost" size="sm" className="gap-1.5">
                <Link
                  to="/users/$username"
                  aria-label={user.displayName}
                  params={{ username: user.username }}
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary"
                  >
                    <Avatar id={user.avatarId} name={user.displayName} />
                  </span>
                  <span className="hidden max-w-28 truncate sm:inline">{user.displayName}</span>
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
