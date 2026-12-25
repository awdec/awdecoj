import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { RefreshCw, RotateCcw, Search, SearchX, TriangleAlert, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { listProblems, loadLegacyTagCounts } from "@/features/problems/api";
import { TagFilter } from "@/features/problems/tag-filter";
import { ProblemRow } from "@/features/problems/problem-row";
import { fitPageSize, pageForOffset } from "@/features/problems/page-size";
import {
  serializeProblemDifficultyParam,
  serializeProblemQueryParam,
  serializeProblemTagsParam,
  validateProblemsSearch,
  type ProblemsSearch,
} from "@/features/problems/search-params";
import { difficultyLabels, type Difficulty } from "@/features/problems/types";
import { shouldAnimateLayout } from "@/lib/motion-preferences";
import { serializePageParam } from "@/lib/pagination-search";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { cn } from "@/lib/utils";

const EMPTY_TAGS: string[] = [];

export const Route = createFileRoute("/problems/")({
  // Return explicit `undefined` keys so TanStack Router overwrites raw invalid search params.
  validateSearch: validateProblemsSearch,
  component: ProblemsPage,
});

const difficultyOptions: { value: Difficulty | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "easy", label: difficultyLabels.easy },
  { value: "medium", label: difficultyLabels.medium },
  { value: "hard", label: difficultyLabels.hard },
];

function ProblemsPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const page = search.page ?? 1;
  const difficulty: Difficulty | "all" = search.difficulty ?? "all";
  const tags = search.tag ?? EMPTY_TAGS;
  const urlQuery = search.q ?? "";
  const [query, setQuery] = useState(urlQuery);
  const lastUrlQueryRef = useRef(urlQuery);
  const pendingQueryRef = useRef<string | null>(null);
  const listArea = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(0);
  // 只在主动翻页时更新锚点，连续拖动窗口不能让题目位置逐次向前偏移；刷新时用 URL 页码初始化。
  // pendingPageRef 记录组件发起但尚未被 Router 提交的页码，避免中间重渲染误覆写 anchorRef。
  const anchorRef = useRef<number | null>(null);
  const lastPageRef = useRef(page);
  const pendingPageRef = useRef<number | null>(null);

  useEffect(() => {
    if (pendingQueryRef.current !== null) {
      if (urlQuery === pendingQueryRef.current) {
        pendingQueryRef.current = null;
      }
      return;
    }
    if (urlQuery !== lastUrlQueryRef.current) {
      lastUrlQueryRef.current = urlQuery;
      setQuery(urlQuery);
    }
  }, [urlQuery]);

  useEffect(() => {
    if (pendingPageRef.current !== null) {
      if (page === pendingPageRef.current) {
        pendingPageRef.current = null;
      }
      return;
    }
    if (page !== lastPageRef.current) {
      lastPageRef.current = page;
      anchorRef.current = pageSize > 0 ? (page - 1) * pageSize : null;
    }
  }, [page, pageSize]);

  function setPage(next: number, replace = false) {
    const safePage = Math.max(1, next);
    pendingPageRef.current = safePage !== page ? safePage : null;
    lastPageRef.current = safePage;
    anchorRef.current = pageSize > 0 ? (safePage - 1) * pageSize : null;
    void navigate({
      search: (prev) => ({ ...prev, page: serializePageParam(safePage) }),
      replace,
    });
  }

  useLayoutEffect(() => {
    const area = listArea.current;
    if (!area) return;
    // 列表区域由剩余高度决定，不依赖当前页题数，避免末页和加载态反复改变分页。
    function measure(element: HTMLDivElement) {
      const style = getComputedStyle(element);
      const size = fitPageSize(
        element.getBoundingClientRect().height,
        parseFloat(style.minHeight),
        parseFloat(style.rowGap),
      );
      setPageSize(size);
      if (anchorRef.current === null) {
        anchorRef.current = (lastPageRef.current - 1) * size;
      } else {
        const anchoredPage = pageForOffset(anchorRef.current, size);
        if (anchoredPage !== lastPageRef.current) {
          pendingPageRef.current = anchoredPage;
          lastPageRef.current = anchoredPage;
          void navigate({
            search: (prev) => ({ ...prev, page: serializePageParam(anchoredPage) }),
            replace: true,
          });
        }
      }
    }
    measure(area);
    const observer = new ResizeObserver(() => measure(area));
    observer.observe(area);
    return () => observer.disconnect();
  }, [navigate]);
  const reduceMotion = useReducedMotion();
  const debouncedQuery = useDebouncedValue(query, 300);

  const problemsQuery = useQuery({
    queryKey: ["problems", debouncedQuery, difficulty, tags, page, pageSize],
    queryFn: ({ signal }) =>
      listProblems({ query: debouncedQuery, difficulty, tags, page, pageSize }, signal),
    enabled: pageSize > 0,
    placeholderData: keepPreviousData,
    retry: 1,
    staleTime: 15_000,
  });

  useEffect(() => {
    const data = problemsQuery.data;
    if (!data || problemsQuery.isPlaceholderData || problemsQuery.isFetching) return;
    const maxPage = Math.max(1, data.totalPages);
    if (page > maxPage) {
      pendingPageRef.current = maxPage !== page ? maxPage : null;
      lastPageRef.current = maxPage;
      anchorRef.current = pageSize > 0 ? (maxPage - 1) * pageSize : null;
      void navigate({
        search: (prev) => ({ ...prev, page: serializePageParam(maxPage) }),
        replace: true,
      });
    }
  }, [
    navigate,
    page,
    pageSize,
    problemsQuery.data,
    problemsQuery.isFetching,
    problemsQuery.isPlaceholderData,
  ]);

  const counts = problemsQuery.data?.difficultyCounts ?? { easy: 0, medium: 0, hard: 0 };
  const allCount = counts.easy + counts.medium + counts.hard;
  const legacyCounts = useQuery({
    queryKey: ["problems", "legacy-tag-counts", allCount],
    queryFn: ({ signal }) => loadLegacyTagCounts(signal),
    enabled:
      !!problemsQuery.data && !problemsQuery.data.tagCounts && allCount > 0 && allCount <= 50,
    staleTime: 15_000,
    retry: false,
  });
  const activeFilters = (query.trim() ? 1 : 0) + (difficulty !== "all" ? 1 : 0) + tags.length;

  function applyFilterNavigate(patch: Partial<ProblemsSearch>) {
    if (page !== 1) {
      pendingPageRef.current = 1;
      lastPageRef.current = 1;
      anchorRef.current = pageSize > 0 ? 0 : null;
    }
    void navigate({
      search: (prev) => ({
        ...prev,
        ...patch,
        page: undefined,
      }),
      replace: true,
    });
  }

  function changeQuery(value: string) {
    setQuery(value);
    const serialized = serializeProblemQueryParam(value);
    const nextUrlQuery = serialized ?? "";
    const currentUrlQuery = pendingQueryRef.current ?? urlQuery;
    if (nextUrlQuery === currentUrlQuery) return;
    pendingQueryRef.current = nextUrlQuery !== urlQuery ? nextUrlQuery : null;
    lastUrlQueryRef.current = nextUrlQuery;
    applyFilterNavigate({ q: serialized });
  }

  function changeDifficulty(value: Difficulty | "all") {
    if (value === difficulty && page === 1) return;
    applyFilterNavigate({ difficulty: serializeProblemDifficultyParam(value) });
  }

  function changeTags(value: string[]) {
    applyFilterNavigate({ tag: serializeProblemTagsParam(value) });
  }

  function resetFilters() {
    setQuery("");
    pendingQueryRef.current = urlQuery !== "" ? "" : null;
    lastUrlQueryRef.current = "";
    applyFilterNavigate({
      q: undefined,
      difficulty: undefined,
      tag: undefined,
    });
  }

  return (
    <div className="problem-library flex h-full flex-col gap-3 sm:gap-4">
      <section className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">题库</h1>
        <dl className="grid grid-cols-4 gap-2 sm:gap-5">
          <Stat label="题目" value={allCount} />
          <Stat label="简单" value={counts.easy} tone="success" />
          <Stat label="中等" value={counts.medium} tone="warning" />
          <Stat label="困难" value={counts.hard} tone="destructive" />
        </dl>
      </section>

      <Card className="bg-card/60">
        <CardContent className="space-y-3 p-3 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => changeQuery(event.target.value)}
                placeholder="搜索题号、标题或标签…"
                className="pr-9 pl-9"
                aria-label="搜索题目"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => changeQuery("")}
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label="清空搜索"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div
              className="flex items-center gap-1 rounded-lg border border-border/70 bg-muted/20 p-1"
              role="group"
              aria-label="按难度筛选"
            >
              {difficultyOptions.map((option) => {
                const active = difficulty === option.value;
                const count = option.value === "all" ? allCount : counts[option.value];
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => changeDifficulty(option.value)}
                    className={cn(
                      "rounded-md px-1.5 sm:px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    )}
                  >
                    {option.label}
                    <span
                      className={cn(
                        "ml-1.5 font-mono text-[10px]",
                        active ? "text-primary-foreground/70" : "text-muted-foreground/60",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {problemsQuery.isPending ? (
            <Skeleton className="h-7 w-full rounded-full" />
          ) : (
            <TagFilter
              tags={problemsQuery.data?.tags ?? []}
              counts={problemsQuery.data?.tagCounts ?? legacyCounts.data ?? {}}
              value={tags}
              onChange={changeTags}
            />
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          共 <span className="font-mono text-foreground">{problemsQuery.data?.total ?? 0}</span>{" "}
          道题
          {problemsQuery.data?.solvedCount != null ? (
            <>
              {" · 已通过 "}
              <span className="font-mono text-success">{problemsQuery.data.solvedCount}</span> 道题
            </>
          ) : null}
          {activeFilters > 0 ? ` · ${activeFilters} 个筛选条件` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          <span
            className={cn("text-primary/80", !problemsQuery.isFetching && "invisible")}
            aria-live="polite"
          >
            更新中…
          </span>
        </p>
      </div>

      <div
        ref={listArea}
        className="min-h-[var(--row-height)] flex-1 gap-2.5 [--row-height:7rem] sm:[--row-height:5rem]"
      >
        {problemsQuery.isPending ? (
          <ProblemListSkeleton pageSize={pageSize} />
        ) : problemsQuery.isError ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <TriangleAlert className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium">题库加载失败</p>
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                请检查网络连接后重试。
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void problemsQuery.refetch()}>
              <RefreshCw aria-hidden="true" />
              重试
            </Button>
          </div>
        ) : problemsQuery.data.items.length > 0 ? (
          <motion.ul
            layout={shouldAnimateLayout(reduceMotion)}
            className={cn(
              "grid grid-cols-1 gap-[inherit] auto-rows-[var(--row-height)]",
              problemsQuery.isFetching && "opacity-60",
            )}
            aria-busy={problemsQuery.isFetching}
          >
            {problemsQuery.data.items.slice(0, pageSize).map((problem, index) => (
              <motion.li
                layout={shouldAnimateLayout(reduceMotion)}
                key={problem.slug}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: reduceMotion ? 0 : index * 0.035,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <ProblemRow problem={problem} />
              </motion.li>
            ))}
          </motion.ul>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/30 px-4 py-3 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <SearchX className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium">没有匹配的题目</p>
              <p className="text-xs text-muted-foreground">试试更换关键词、难度或标签。</p>
            </div>
            <Button variant="outline" size="sm" onClick={resetFilters}>
              <RotateCcw aria-hidden="true" />
              清除筛选
            </Button>
          </div>
        )}
      </div>
      <div className="h-8 shrink-0">
        <Pagination
          page={problemsQuery.data?.page ?? 1}
          totalPages={problemsQuery.data?.totalPages ?? 1}
          className="max-sm:gap-0.5 max-sm:[&_button]:size-7"
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}

function ProblemListSkeleton({ pageSize }: { pageSize: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-[inherit] auto-rows-[var(--row-height)]"
      aria-label="题库加载中"
    >
      {Array.from({ length: pageSize }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3.5 rounded-xl border border-border/70 bg-card/40 px-3 py-2 sm:px-4"
        >
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-14 rounded-md" />
              <Skeleton className="h-4 w-1/3" />
            </div>
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="hidden h-4 w-20 sm:block" />
        </div>
      ))}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "success" | "warning" | "destructive";
}) {
  return (
    <div className="min-w-12 sm:min-w-16">
      <dt className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "mt-1 font-mono text-xl font-semibold tracking-tight",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
          tone === "destructive" && "text-destructive",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
