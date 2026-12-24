import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { ChevronDown, LogOut, Search, ShieldCheck, User } from "lucide-react";
import { useRef, useState } from "react";

import logoUrl from "@/assets/modern-m.svg";
import { openCommandPalette } from "@/components/command-palette-items";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { canAccessAdmin } from "@/features/admin/navigation";
import { useAuth } from "@/features/auth/use-auth";
import { Avatar } from "@/features/profile/avatar";
import { cn } from "@/lib/utils";

const NAV_LINK_CLASS =
  "rounded-md px-1.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:px-3 sm:py-2 sm:text-sm";
const NAV_ACTIVE_PROPS = { className: "bg-accent text-foreground" };
const USER_MENU_ITEM_CLASS =
  "group flex h-8 items-center gap-2 rounded-md px-2 text-xs font-medium whitespace-nowrap text-popover-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function SiteHeader() {
  const { user, isAdmin, canManageProblems, logout } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [userMenuHovered, setUserMenuHovered] = useState(false);
  const [userMenuFocused, setUserMenuFocused] = useState(false);
  const userMenuTriggerRef = useRef<HTMLAnchorElement>(null);
  const suppressNextFocusOpenRef = useRef(false);
  const roles = { isAdmin, canManageProblems };
  const hasAdminAccess = canAccessAdmin(roles);
  const userMenuOpen = Boolean(user) && (userMenuHovered || userMenuFocused);
  const isAdminArea = pathname === "/admin" || pathname.startsWith("/admin/");
  const showAdminNav = isAdminArea;

  function closeUserMenu() {
    setUserMenuHovered(false);
    setUserMenuFocused(false);
  }

  async function handleLogout() {
    await logout();
    void navigate({ to: "/login" });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-1.5 px-2.5 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-4 xl:gap-8">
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
              className="flex items-center gap-0.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] sm:gap-1"
              aria-label="主导航"
            >
              <Link to="/" className={NAV_LINK_CLASS} activeProps={NAV_ACTIVE_PROPS}>
                首页
              </Link>
              {showAdminNav ? (
                hasAdminAccess ? (
                  <Link to="/admin" className={NAV_LINK_CLASS} activeProps={NAV_ACTIVE_PROPS}>
                    管理后台
                  </Link>
                ) : null
              ) : (
                <>
                  <Link to="/problems" className={NAV_LINK_CLASS} activeProps={NAV_ACTIVE_PROPS}>
                    题库
                  </Link>
                  <Link to="/submissions" className={NAV_LINK_CLASS} activeProps={NAV_ACTIVE_PROPS}>
                    提交<span className="sr-only sm:not-sr-only">记录</span>
                  </Link>
                </>
              )}
            </nav>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2 max-sm:[&_button]:px-1.5">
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
            <div className="flex items-center gap-1 sm:gap-2">
              <div
                className="relative flex items-center"
                onMouseEnter={() => setUserMenuHovered(true)}
                onMouseLeave={() => setUserMenuHovered(false)}
                onFocus={() => {
                  if (suppressNextFocusOpenRef.current) {
                    suppressNextFocusOpenRef.current = false;
                    return;
                  }
                  setUserMenuFocused(true);
                }}
                onBlur={(event) => {
                  const nextFocus = event.relatedTarget as Node | null;
                  if (!event.currentTarget.contains(nextFocus)) {
                    setUserMenuFocused(false);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    const focusedInsideMenu =
                      document.activeElement !== userMenuTriggerRef.current &&
                      event.currentTarget.contains(document.activeElement);
                    closeUserMenu();
                    if (focusedInsideMenu) {
                      suppressNextFocusOpenRef.current = true;
                      userMenuTriggerRef.current?.focus();
                    }
                  }
                }}
              >
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "gap-1.5 transition-colors max-sm:px-1.5 sm:min-w-28 [&_svg]:size-3",
                    userMenuOpen &&
                      "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  <Link
                    ref={userMenuTriggerRef}
                    to="/users/$username"
                    aria-label={user.displayName}
                    aria-expanded={userMenuOpen}
                    aria-controls="user-menu"
                    params={{ username: user.username }}
                    onClick={closeUserMenu}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary"
                    >
                      <Avatar id={user.avatarId} name={user.displayName} />
                    </span>
                    <span className="hidden max-w-28 truncate sm:inline">{user.displayName}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
                        userMenuOpen ? "rotate-180 text-foreground" : "text-muted-foreground",
                      )}
                    />
                  </Link>
                </Button>
                <div
                  className={cn(
                    "absolute top-full right-0 z-50 w-28 pt-1.5 transition-[opacity,transform] duration-150 ease-out sm:inset-x-0 sm:w-full motion-reduce:transition-none",
                    userMenuOpen
                      ? "visible translate-y-0 opacity-100"
                      : "invisible -translate-y-1 opacity-0",
                  )}
                >
                  <div
                    id="user-menu"
                    role="group"
                    aria-label="用户菜单"
                    aria-hidden={!userMenuOpen}
                    className="rounded-lg border border-border/80 bg-popover p-1 text-popover-foreground shadow-lg shadow-black/8 dark:shadow-black/35"
                  >
                    <Link
                      to="/users/$username"
                      params={{ username: user.username }}
                      onClick={closeUserMenu}
                      className={USER_MENU_ITEM_CLASS}
                    >
                      <User
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary"
                      />
                      <span>个人中心</span>
                    </Link>
                    {hasAdminAccess ? (
                      <>
                        <div aria-hidden="true" className="my-1 h-px bg-border/60" />
                        <Link to="/admin" onClick={closeUserMenu} className={USER_MENU_ITEM_CLASS}>
                          <ShieldCheck
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary"
                          />
                          <span>管理后台</span>
                        </Link>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                title="登出"
                aria-label="登出"
              >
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
