import { useMemo, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { RotateCcw, Search, SearchX, SlidersHorizontal, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { PAGE_SIZE, filterProblems, paginate } from "@/features/problems/filter";
import { ProblemRow } from "@/features/problems/problem-row";
import { listProblemTags, problems } from "@/features/problems/mock-problems";
import { difficultyLabels, type Difficulty } from "@/features/problems/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problems/")({
  component: ProblemsPage,
});

const allTags = listProblemTags();
const difficultyOptions: { value: Difficulty | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "easy", label: difficultyLabels.easy },
  { value: "medium", label: difficultyLabels.medium },
  { value: "hard", label: difficultyLabels.hard },
];

const difficultyCounts = {
  all: problems.length,
  easy: problems.filter((problem) => problem.difficulty === "easy").length,
  medium: problems.filter((problem) => problem.difficulty === "medium").length,
  hard: problems.filter((problem) => problem.difficulty === "hard").length,
};

function ProblemsPage() {
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty | "all">("all");
  const [tag, setTag] = useState<string | "all">("all");
  const [page, setPage] = useState(1);
  const reduceMotion = useReducedMotion();

  const filtered = useMemo(
    () => filterProblems(problems, { query, difficulty, tag }),
    [query, difficulty, tag],
  );
  const pageResult = useMemo(() => paginate(filtered, page, PAGE_SIZE), [filtered, page]);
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
            D1 · 题库与编辑器
          </Badge>
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              选择一道题，
              <span className="text-muted-foreground">开始真实编码。</span>
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              当前使用 8 道本地 Mock 题目验证题库、题面渲染、CodeMirror 编辑器与草稿保存。D2
              将切换到真实数据库与公开 API，D3 接入 go-judge 后提交才会真正编译运行。
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-4 gap-3 sm:gap-5">
          <Stat label="题目" value={difficultyCounts.all} />
          <Stat label="简单" value={difficultyCounts.easy} tone="success" />
          <Stat label="中等" value={difficultyCounts.medium} tone="warning" />
          <Stat label="困难" value={difficultyCounts.hard} tone="destructive" />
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
                      {difficultyCounts[option.value]}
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
            {allTags.map((item) => (
              <TagChip key={item} active={tag === item} onClick={() => changeTag(item)}>
                {item}
              </TagChip>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          共 <span className="font-mono text-foreground">{pageResult.totalItems}</span> 道题
          {activeFilters > 0 ? ` · ${activeFilters} 个筛选条件` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          第 <span className="font-mono text-foreground">{pageResult.page}</span> /{" "}
          <span className="font-mono">{pageResult.totalPages}</span> 页
        </p>
      </div>

      {pageResult.items.length > 0 ? (
        <motion.ul layout className="space-y-2.5">
          {pageResult.items.map((problem, index) => (
            <motion.li
              layout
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
        page={pageResult.page}
        totalPages={pageResult.totalPages}
        onPageChange={setPage}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-card/40 p-4 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:items-center">
        <Badge variant="warning" className="w-fit shrink-0">
          Mock 数据
        </Badge>
        <p>
          题目内容仅用于 D1 交互验收，隐藏测试点与真实统计不会出现在这里。D2 将按 `/api/v1/problems`
          契约接入数据库。
        </p>
      </div>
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
