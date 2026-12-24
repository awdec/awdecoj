import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Flame, ListChecks, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/use-auth";
import { getJudgeActivity } from "@/features/home/api";
import { DailyCheckInCard } from "@/features/home/daily-check-in";
import { JudgePulse } from "@/features/home/judge-pulse";
import {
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

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const { user } = useAuth();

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

  const problems = problemsQuery.data?.items ?? [];
  const recommendations = pickRecommendations(problems);
  const buckets = activityQuery.data?.buckets ?? [];

  return (
    <div className="home-dashboard animate-rise flex flex-col gap-4 lg:h-full">
      <section className="flex min-w-0 shrink-0 flex-row items-center justify-start gap-3">
        <p className="shrink-0 text-left font-mono text-xs text-primary">
          {new Date().toLocaleDateString("zh-CN", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
        <h1 className="min-w-0 truncate text-left text-lg font-semibold tracking-tight sm:text-3xl">
          {greeting(new Date().getHours())}，{user?.displayName}
        </h1>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-2">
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

        <DailyCheckInCard />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-2">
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
                      {submission.verdict ? (
                        <VerdictBadge verdict={submission.verdict} showDescription={false} />
                      ) : null}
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
