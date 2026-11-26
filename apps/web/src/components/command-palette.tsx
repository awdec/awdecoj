import { CornerDownLeft, Moon, Search, Sun } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { useTheme } from "@/components/theme-provider";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/features/auth/use-auth";
import { listProblems } from "@/features/problems/api";
import {
  GROUP_ORDER,
  OPEN_COMMAND_PALETTE_EVENT,
  SEARCH_DEBOUNCE_MS,
  filterCommandItems,
  type CommandItem,
} from "@/components/command-palette-items";
import { cn } from "@/lib/utils";

export function CommandPalette() {
  const { user, isAdmin, canManageProblems } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Closing always clears the query so the palette reopens with the full command list.
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setDebouncedQuery("");
  }, []);

  // Ctrl/Cmd + K toggles the palette from anywhere; the header button uses the custom event.
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    };
  }, [user]);

  // Debounce the problem search; state is only set from the timer callback, never in the effect body.
  useEffect(() => {
    if (!open || query === debouncedQuery) return;
    const timer = window.setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [open, query, debouncedQuery]);

  // Problem search hits the same list API as the problem page; only PUBLIC problems come back.
  const searchQuery = useQuery({
    queryKey: ["command-palette-problems", debouncedQuery],
    queryFn: ({ signal }) =>
      listProblems(
        { query: debouncedQuery, difficulty: "all", tag: "all", page: 1, pageSize: 8 },
        signal,
      ),
    enabled: open && debouncedQuery.trim().length > 0,
    staleTime: 30_000,
  });

  const items = useMemo<CommandItem[]>(() => {
    const go =
      (
        path:
          | "/"
          | "/problems"
          | "/submissions"
          | "/admin/problems"
          | "/admin/rejudge"
          | "/admin/system"
          | "/admin/invitations",
      ) =>
      () => {
        close();
        void navigate({ to: path });
      };
    const pages: CommandItem[] = [
      {
        id: "page-home",
        label: "训练总览",
        hint: "首页",
        keywords: "home 首页 总览",
        group: "跳转",
        run: go("/"),
      },
      {
        id: "page-problems",
        label: "题库",
        keywords: "problems 题目",
        group: "跳转",
        run: go("/problems"),
      },
      {
        id: "page-submissions",
        label: "提交记录",
        keywords: "submissions 记录",
        group: "跳转",
        run: go("/submissions"),
      },
      {
        id: "page-profile",
        label: "我的主页",
        hint: user?.username,
        keywords: "profile user 个人",
        group: "跳转",
        run: () => {
          close();
          void navigate({ to: "/users/$username", params: { username: user?.username ?? "" } });
        },
      },
    ];
    // Admin destinations are only offered to roles whose guard lets them in.
    if (canManageProblems) {
      pages.push(
        {
          id: "page-admin-problems",
          label: "出题后台",
          keywords: "admin problems 出题",
          group: "跳转",
          run: go("/admin/problems"),
        },
        {
          id: "page-admin-rejudge",
          label: "重判中心",
          keywords: "admin rejudge 重判",
          group: "跳转",
          run: go("/admin/rejudge"),
        },
        {
          id: "page-admin-system",
          label: "队列监控",
          keywords: "admin system queue 队列",
          group: "跳转",
          run: go("/admin/system"),
        },
      );
    }
    if (isAdmin) {
      pages.push({
        id: "page-admin-invitations",
        label: "邀请码管理",
        keywords: "admin invitations 邀请码",
        group: "跳转",
        run: go("/admin/invitations"),
      });
    }
    const actions: CommandItem[] = [
      {
        id: "action-theme",
        label: theme === "dark" ? "切换到亮色主题" : "切换到暗色主题",
        keywords: "theme 主题 light dark",
        group: "操作",
        run: () => {
          close();
          toggleTheme();
        },
      },
    ];
    const problems: CommandItem[] = (searchQuery.data?.items ?? []).map((problem) => ({
      id: `problem-${problem.slug}`,
      label: problem.title,
      hint: problem.code,
      keywords: `${problem.code} ${problem.tags.join(" ")}`,
      group: "题目" as const,
      run: () => {
        close();
        void navigate({ to: "/problems/$slug", params: { slug: problem.slug } });
      },
    }));
    const all = [...pages, ...problems, ...actions];
    return GROUP_ORDER.flatMap((group) => all.filter((item) => item.group === group));
  }, [
    canManageProblems,
    close,
    isAdmin,
    navigate,
    searchQuery.data,
    theme,
    toggleTheme,
    user?.username,
  ]);

  const visible = filterCommandItems(items, query);
  // Results arrive asynchronously, so the highlighted row is clamped instead of reset by an effect.
  const currentIndex = Math.min(activeIndex, Math.max(visible.length - 1, 0));

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">命令面板</DialogTitle>
        <DialogDescription className="sr-only">
          搜索题目、跳转页面或切换主题。使用上下方向键选择，回车执行，Esc 关闭。
        </DialogDescription>
        <div className="flex items-center gap-3 border-b border-border/60 px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-label="搜索题目、页面或操作"
            aria-activedescendant={
              visible[currentIndex] ? `command-item-${currentIndex}` : undefined
            }
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIndex(visible.length === 0 ? 0 : (currentIndex + 1) % visible.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIndex(
                  visible.length === 0 ? 0 : (currentIndex - 1 + visible.length) % visible.length,
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                visible[currentIndex]?.run();
              }
            }}
            placeholder="搜索题目、跳转页面、切换主题…"
            className="h-14 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
          />
          <kbd className="hidden rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            Esc
          </kbd>
        </div>

        <ul
          id="command-palette-listbox"
          role="listbox"
          aria-label="命令"
          className="max-h-[360px] overflow-y-auto p-2"
        >
          {visible.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-muted-foreground">
              {searchQuery.isFetching ? "正在搜索题目…" : "没有匹配的结果"}
            </li>
          ) : (
            visible.map((item, index) => {
              const showGroupHeader = index === 0 || visible[index - 1]?.group !== item.group;
              const active = index === currentIndex;
              return (
                <li key={item.id} className="list-none">
                  {showGroupHeader ? (
                    <p className="px-3 pt-2 pb-1 text-[11px] tracking-wide text-muted-foreground uppercase">
                      {item.group}
                    </p>
                  ) : null}
                  <div
                    id={`command-item-${index}`}
                    role="option"
                    aria-selected={active}
                    // The option is highlighted by moving the index, not by tabbing through the list.
                    tabIndex={-1}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={item.run}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm",
                      active && "bg-accent",
                    )}
                  >
                    {item.group === "操作" ? (
                      theme === "dark" ? (
                        <Sun className="size-4 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <Moon className="size-4 text-muted-foreground" aria-hidden="true" />
                      )
                    ) : (
                      <Search className="size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint ? (
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {item.hint}
                      </span>
                    ) : null}
                    {active ? (
                      <CornerDownLeft
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
