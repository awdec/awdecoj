import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Code2,
  History,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { getSubmission, listSubmissions } from "./api";
import { formatScore } from "./format-score";
import { JudgeModeBadge } from "./judge-mode-badge";
import { languageLabels, submissionStatusLabels, type Language, type Verdict } from "./types";
import { VerdictBadge } from "./verdict-badge";

const PAGE_SIZE = 5;

export interface ProblemSubmissionsPanelProps {
  problemSlug: string;
  onRestoreCode: (language: Language, sourceCode: string) => void;
  page?: number;
  onPageChange?: (page: number, replace?: boolean) => void;
}

export function ProblemSubmissionsPanel({
  problemSlug,
  onRestoreCode,
  page: controlledPage,
  onPageChange,
}: ProblemSubmissionsPanelProps) {
  const [internalPage, setInternalPage] = useState(1);
  const page = controlledPage ?? internalPage;
  const setPage = (next: number, replace = false) => {
    const safePage = Math.max(1, next);
    if (onPageChange) {
      onPageChange(safePage, replace);
    } else {
      setInternalPage(safePage);
    }
  };
  const [verdict, setVerdict] = useState<Verdict | "all">("all");
  const [language, setLanguage] = useState<Language | "all">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["submissions", "problem", problemSlug, verdict, language, page],
    queryFn: ({ signal }) =>
      listSubmissions({ page, pageSize: PAGE_SIZE, problemSlug, verdict, language }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      return items.some((item) => item.status !== "FINISHED" && item.status !== "CANCELLED")
        ? 1200
        : false;
    },
  });

  const detailQuery = useQuery({
    queryKey: ["submission", expandedId],
    queryFn: ({ signal }) => getSubmission(expandedId ?? "", signal),
    enabled: Boolean(expandedId),
  });

  useEffect(() => {
    if (!onPageChange) return;
    const data = listQuery.data;
    if (!data || listQuery.isPlaceholderData || listQuery.isFetching) return;
    const maxPage = Math.max(1, data.totalPages);
    if (page > maxPage) {
      onPageChange(maxPage, true);
    }
  }, [listQuery.data, listQuery.isFetching, listQuery.isPlaceholderData, onPageChange, page]);

  async function handleRestore(id: string) {
    setRestoringId(id);
    try {
      const detail = await getSubmission(id);
      onRestoreCode(detail.language, detail.sourceCode);
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="按判题结果筛选"
          value={verdict}
          onChange={(event) => {
            setVerdict(event.target.value as Verdict | "all");
            if (page !== 1) setPage(1, true);
          }}
          className="h-8 rounded-md border border-border/70 bg-background px-2.5 text-xs"
        >
          <option value="all">全部结果</option>
          {(["AC", "WA", "TLE", "MLE", "RE", "OLE", "CE", "SE"] as const).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>

        <select
          aria-label="按语言筛选"
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value as Language | "all");
            if (page !== 1) setPage(1, true);
          }}
          className="h-8 rounded-md border border-border/70 bg-background px-2.5 text-xs"
        >
          <option value="all">全部语言</option>
          <option value="cpp20">C++20</option>
          <option value="python3">Python 3</option>
        </select>
      </div>

      {listQuery.isPending ? (
        <div className="space-y-2.5">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : listQuery.isError && !listQuery.data ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 py-10 text-center text-xs">
          <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
          <p className="font-medium text-destructive">提交历史加载失败，请重试。</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void listQuery.refetch()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              重试
            </Button>
            {page > 1 ? (
              <Button size="sm" variant="ghost" onClick={() => setPage(1, true)}>
                回到第 1 页
              </Button>
            ) : null}
          </div>
        </div>
      ) : !listQuery.data || listQuery.data.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border/70 py-10 text-center text-xs text-muted-foreground">
          <History className="size-5 text-muted-foreground/60" aria-hidden="true" />
          <p>当前账号在本题暂无匹配的提交记录。</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {listQuery.data.items.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-lg border border-border/70 bg-muted/15 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.verdict ? (
                      <VerdictBadge verdict={item.verdict} showDescription={false} />
                    ) : (
                      <Badge variant="secondary" className="gap-1">
                        <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                        {submissionStatusLabels[item.status] ?? item.status}
                      </Badge>
                    )}
                    <JudgeModeBadge mode={item.judgeMode} />
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {languageLabels[item.language]}
                    </Badge>
                    {item.judgeMode === "ioi" ? (
                      <>
                        <span className="font-mono text-[11px] font-semibold text-primary">
                          {formatScore(item.score)} 分
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          通过 {item.passedCount ?? 0}/{item.totalCount}
                        </span>
                      </>
                    ) : null}
                    {item.timeMs !== null ? (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {item.timeMs} ms
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {formatShortTime(item.createdAt)}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setExpandedId(expanded ? null : item.id)}
                  >
                    <Code2 className="size-3.5" aria-hidden="true" />
                    {expanded ? "收起代码" : "查看代码"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={restoringId === item.id}
                    onClick={() => void handleRestore(item.id)}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    回填到编辑器
                  </Button>
                  <Link
                    to="/submissions/$id"
                    params={{ id: item.id }}
                    className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    详情
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {expanded ? (
                  <div className="mt-3">
                    {detailQuery.isPending ? (
                      <Skeleton className="h-24 w-full" />
                    ) : detailQuery.data ? (
                      <pre className="max-h-56 overflow-auto rounded-lg border border-border/70 bg-editor p-3 font-mono text-xs whitespace-pre-wrap">
                        {detailQuery.data.sourceCode}
                      </pre>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}

          <Pagination
            page={listQuery.data.page}
            totalPages={listQuery.data.totalPages}
            onPageChange={(next) => setPage(next)}
            className="pt-2"
          />
        </div>
      )}
    </div>
  );
}

function formatShortTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}
