import { useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { listProblems } from "@/features/problems/api";
import { ProblemRow } from "@/features/problems/problem-row";
import { PROBLEM_PAGE_SIZE, difficultyLabels, type Difficulty } from "@/features/problems/types";
import { shouldAnimateLayout } from "@/lib/motion-preferences";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problems/")({
  component: ProblemsPage,
});

const difficultyOptions: { value: Difficulty | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "easy", label: difficultyLabels.easy },
  { value: "medium", label: difficultyLabels.medium },
  { value: "hard", label: difficultyLabels.hard },
];

function ProblemsPage() {
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty | "all">("all");
  const [tag, setTag] = useState<string | "all">("all");
  const [page, setPage] = useState(1);
  const reduceMotion = useReducedMotion();
  const debouncedQuery = useDebouncedValue(query, 300);

  const problemsQuery = useQuery({
    queryKey: ["problems", debouncedQuery, difficulty, tag, page, PROBLEM_PAGE_SIZE],
    queryFn: ({ signal }) =>
      listProblems(
        { query: debouncedQuery, difficulty, tag, page, pageSize: PROBLEM_PAGE_SIZE },
        signal,
      ),
    placeholderData: keepPreviousData,
    retry: 1,
    staleTime: 15_000,
  });

  const counts = problemsQuery.data?.difficultyCounts ?? { easy: 0, medium: 0, hard: 0 };
  const allCount = counts.easy + counts.medium + counts.hard;
  const activeFilters =
    (query.trim() ? 1 : 0) + (difficulty !== "all" ? 1 : 0) + (tag !== "all" ? 1 : 0);

  function changeQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  function changeDifficulty(value: Difficulty | "all") {
    setDifficulty(value);
    setPage(1);
  }

  function changeTag(value: string | "all") {
    setTag(value);
    setPage(1);
  }

  function resetFilters() {
    setQuery("");
    setDifficulty("all");
    setTag("all");
    setPage(1);
  }

  return (
    <div className="animate-rise space-y-8">
      <section className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-4">
          <Badge variant="outline" className="gap-2 border-primary/25 bg-primary/5 text-primary">
            <span className="size-1.5 rounded-full bg-primary" />
            V0.2 · C++20 / Python 3 真实判题
          </Badge>
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              选择一道题，
              <span className="text-muted-foreground">开始真实编码。</span>
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              题目、样例与限制来自 PostgreSQL 公开 API。提交由独立 Judge Worker 在 go-judge
              沙箱中真实编译并逐个运行测试点，结果写回数据库。
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-4 gap-3 sm:gap-5">
          <Stat label="题目" value={allCount} />
          <Stat label="简单" value={counts.easy} tone="success" />
          <Stat label="中等" value={counts.medium} tone="warning" />
          <Stat label="困难" value={counts.hard} tone="destructive" />
        </dl>
      </section>

      <Card className="bg-card/60">
        <CardContent className="space-y-4 pt-5">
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
                      "rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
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

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase">
              <SlidersHorizontal className="size-3" aria-hidden="true" />
              标签
            </span>
            <TagChip active={tag === "all"} onClick={() => changeTag("all")}>
              全部
            </TagChip>
            {(problemsQuery.data?.tags ?? []).map((item) => (
              <TagChip key={item} active={tag === item} onClick={() => changeTag(item)}>
                {item}
              </TagChip>
            ))}
            {problemsQuery.isPending
              ? Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-6 w-12 rounded-full" />
                ))
              : null}
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          共 <span className="font-mono text-foreground">{problemsQuery.data?.total ?? 0}</span>{" "}
          道题
          {activeFilters > 0 ? ` · ${activeFilters} 个筛选条件` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          第 <span className="font-mono text-foreground">{problemsQuery.data?.page ?? 1}</span> /{" "}
          <span className="font-mono">{problemsQuery.data?.totalPages ?? 1}</span> 页
          {problemsQuery.isFetching ? (
            <span className="ml-2 text-primary/80" aria-live="polite">
              更新中…
            </span>
          ) : null}
        </p>
      </div>

      {problemsQuery.isPending ? (
        <ProblemListSkeleton />
      ) : problemsQuery.isError ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-medium">题库加载失败</p>
            <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
              {problemsQuery.error instanceof Error
                ? problemsQuery.error.message
                : "无法连接 API。"}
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
          className={cn("space-y-2.5", problemsQuery.isFetching && "opacity-60")}
          aria-busy={problemsQuery.isFetching}
        >
          {problemsQuery.data.items.map((problem, index) => (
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
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/30 px-4 py-16 text-center">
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

      <Pagination
        page={problemsQuery.data?.page ?? 1}
        totalPages={problemsQuery.data?.totalPages ?? 1}
        onPageChange={setPage}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-card/40 p-4 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:items-center">
        <Badge variant="outline" className="w-fit shrink-0 border-success/30 text-success">
          D3 · 真实判题
        </Badge>
        <p>
          题库与公开样例来自 `/api/v1/problems`；隐藏测试点不会下发浏览器。提交由独立 Worker 在
          go-judge 沙箱中运行，verdict、耗时与内存均来自真实执行。
        </p>
      </div>
    </div>
  );
}

function ProblemListSkeleton() {
  return (
    <div className="space-y-2.5" aria-label="题库加载中">
      {Array.from({ length: PROBLEM_PAGE_SIZE }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-4 rounded-xl border border-border/70 bg-card/40 p-4"
        >
          <Skeleton className="size-11 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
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
    <div className="min-w-16">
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

function TagChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        active
          ? "border-primary/40 bg-primary/12 text-primary"
          : "border-border/70 text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
