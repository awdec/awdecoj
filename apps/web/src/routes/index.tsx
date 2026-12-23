import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Code2, Flame, ListChecks, Sparkles } from "lucide-react";
import { useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/use-auth";
import { listDrafts } from "@/features/editor/draft";
import { getJudgeActivity } from "@/features/home/api";
import { JudgePulse } from "@/features/home/judge-pulse";
import {
  DRAFT_COUNT,
  RECENT_SUBMISSION_COUNT,
  formatTime,
  greeting,
  pickRecommendations,
} from "@/features/home/recommend";
import { DifficultyBadge } from "@/features/problems/difficulty-badge";
import { listProblems } from "@/features/problems/api";
import { listSubmissions } from "@/features/submissions/api";
import { VerdictBadge } from "@/features/submissions/verdict-badge";
import { languageLabels } from "@/features/submissions/types";
import { getUserProfile } from "@/lib/auth";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const { user } = useAuth();
  const username = user?.username ?? "";

  const profileQuery = useQuery({
    queryKey: ["user-profile", username],
    queryFn: () => getUserProfile(username),
    enabled: Boolean(username),
  });
  const problemsQuery = useQuery({
    queryKey: ["problems", "home-recommendations"],
    queryFn: ({ signal }) =>
      listProblems({ query: "", difficulty: "all", tags: [], page: 1, pageSize: 50 }, signal),
  });
  const recentQuery = useQuery({
    queryKey: ["submissions", "home-recent"],
    queryFn: ({ signal }) =>
      listSubmissions({ page: 1, pageSize: RECENT_SUBMISSION_COUNT }, signal),
  });
  const activityQuery = useQuery({
    queryKey: ["judge-activity"],
    queryFn: ({ signal }) => getJudgeActivity(signal),
    refetchInterval: 60_000,
  });

  // Drafts live only in this browser; storage can be unavailable (private mode), so read defensively.
  const drafts = useMemo(() => {
    try {
      return listDrafts(user?.id ?? "", window.localStorage);
    } catch {
      return [];
    }
  }, [user?.id]);

  const problems = problemsQuery.data?.items ?? [];
  const problemsBySlug = new Map(problems.map((problem) => [problem.slug, problem]));
  const recommendations = pickRecommendations(problems);
  const stats = profileQuery.data?.stats;
  const buckets = activityQuery.data?.buckets ?? [];

  return (
    <div className="home-dashboard animate-rise flex h-full flex-col gap-4">
      <section className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs text-primary">
            {new Date().toLocaleDateString("zh-CN", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting(new Date().getHours())}，{user?.displayName}
          </h1>
        </div>
        <dl className="grid grid-cols-4 gap-3 text-sm sm:gap-4">
          <Stat label="已解决" value={stats?.solvedProblems} />
          <Stat label="尝试过" value={stats?.attemptedProblems} />
          <Stat label="提交" value={stats?.totalSubmissions} />
          <Stat label="通过" value={stats?.acceptedSubmissions} />
        </dl>
      </section>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex min-h-0 flex-col">
          <CardHeader className="shrink-0 p-4 pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Code2 className="size-4 text-primary" aria-hidden="true" />
              继续未完草稿
            </CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-y-auto p-4 pt-0">
            {drafts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
                还没有未完成的草稿。打开任意题目开始写代码，这里就会出现「继续」入口。
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {drafts.slice(0, DRAFT_COUNT).map((draft) => {
                  const problem = problemsBySlug.get(draft.slug);
                  return (
                    <li key={`${draft.slug}:${draft.language}`}>
                      <Link
                        to="/problems/$slug"
                        params={{ slug: draft.slug }}
                        search={{ lang: draft.language }}
                        className="flex h-full flex-col gap-1.5 rounded-lg border border-border/70 bg-muted/15 px-3 py-2 transition-colors hover:border-primary/40 hover:bg-primary/5"
                      >
                        <span className="flex items-center justify-between gap-2 text-sm font-medium">
                          <span className="truncate">{problem?.title ?? draft.slug}</span>
                          <ArrowUpRight
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                          <span className="truncate">{problem?.code ?? draft.slug}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {languageLabels[draft.language]}
                          </Badge>
                          <span className="ml-auto shrink-0">
                            {formatTime(new Date(draft.updatedAt).toISOString())}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="flex min-h-0 flex-col">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Flame className="size-4 text-primary" aria-hidden="true" />
              全站判题脉搏
            </CardTitle>
            {activityQuery.data && (
              <Badge className="bg-primary/10 text-primary">
                排队中 {activityQuery.data.queued}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-y-auto p-4 pt-0">
            {buckets.length ? (
              <JudgePulse buckets={buckets} />
            ) : (
              <p className="grid min-h-40 place-items-center text-sm text-muted-foreground">
                {activityQuery.isPending
                  ? "加载中…"
                  : activityQuery.isError
                    ? "判题统计暂时不可用"
                    : "暂无判题记录"}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex min-h-0 flex-col">
          <CardHeader className="shrink-0 p-4 pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              推荐题单
            </CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-y-auto p-4 pt-0">
            {problemsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">加载中…</p>
            ) : recommendations.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
                题库里的题你都尝试过了。
              </p>
            ) : (
              <ul className="divide-y divide-border/60">
                {recommendations.map((problem) => (
                  <li key={problem.slug}>
                    <Link
                      to="/problems/$slug"
                      params={{ slug: problem.slug }}
                      className="flex items-center gap-3 py-2 text-sm transition-colors hover:text-primary"
                    >
                      <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">
                        {problem.code}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{problem.title}</span>
                      <DifficultyBadge difficulty={problem.difficulty} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/problems" className="mt-2 inline-block text-xs text-primary hover:underline">
              查看全部题目 →
            </Link>
          </CardContent>
        </Card>

        <Card className="flex min-h-0 flex-col">
          <CardHeader className="shrink-0 p-4 pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ListChecks className="size-4 text-primary" aria-hidden="true" />
              近期提交
            </CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-y-auto p-4 pt-0">
            {recentQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">加载中…</p>
            ) : (recentQuery.data?.items.length ?? 0) === 0 ? (
              <p className="rounded-lg border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
                还没有提交。从左边的推荐开始吧。
              </p>
            ) : (
              <ul className="divide-y divide-border/60">
                {recentQuery.data?.items.map((submission) => (
                  <li key={submission.id}>
                    <Link
                      to="/submissions/$id"
                      params={{ id: submission.id }}
                      className="flex items-center gap-3 py-2 text-sm"
                    >
                      {submission.verdict ? <VerdictBadge verdict={submission.verdict} /> : null}
                      <span className="min-w-0 flex-1 truncate">{submission.problem.title}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {languageLabels[submission.language]}
                      </span>
                      <span className="hidden shrink-0 font-mono text-xs text-muted-foreground sm:inline">
                        {formatTime(submission.createdAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link
              to="/submissions"
              className="mt-2 inline-block text-xs text-primary hover:underline"
            >
              查看全部提交 →
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <div className="min-w-16">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-xl font-semibold tabular-nums sm:text-2xl">
        {value === undefined ? "—" : value}
      </dd>
    </div>
  );
}
