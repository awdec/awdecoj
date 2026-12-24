import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { TriangleAlert, UserX } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/use-auth";
import { AccountSettingsDialog } from "@/features/profile/account-settings-dialog";
import { LanguageBreakdown } from "@/features/profile/language-breakdown";
import { ProfileHeatmap } from "@/features/profile/profile-heatmap";
import { ProfileHeader, ProfileMetricStrip } from "@/features/profile/profile-header";
import { SolvedOverviewCard } from "@/features/profile/solved-overview-card";
import { usePreferredJudgeMode } from "@/features/submissions/use-preferred-judge-mode";
import { ApiRequestError } from "@/lib/api";
import { getUserProfile } from "@/lib/auth";
import { ENTRY_EASE, getEntryInitial } from "@/lib/motion-preferences";

export const Route = createFileRoute("/users/$username")({
  component: UserProfilePage,
});

function UserProfilePage() {
  const { username } = Route.useParams();
  const { user: currentUser } = useAuth();
  const reduceMotion = useReducedMotion();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isOwnProfile = currentUser?.username.toLowerCase() === username.toLowerCase();
  const [judgeMode, setJudgeMode] = usePreferredJudgeMode(isOwnProfile);

  // 主页指标、各难度通过、语言分布和热力图始终为全赛制汇总；开关只切换默认提交赛制。
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["user-profile", username],
    queryFn: ({ signal }) => getUserProfile(username, signal),
    placeholderData: keepPreviousData,
  });

  if (isLoading) {
    return (
      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0 })}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18, ease: ENTRY_EASE }}
      >
        <ProfileSkeleton />
      </motion.div>
    );
  }

  if (error || !data) {
    const isNotFound = error instanceof ApiRequestError && error.status === 404;
    return (
      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 8 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: ENTRY_EASE }}
        className="flex min-h-[50vh] flex-col items-center justify-center text-center"
      >
        {isNotFound ? (
          <UserX className="size-10 text-muted-foreground" aria-hidden="true" />
        ) : (
          <TriangleAlert className="size-10 text-destructive" aria-hidden="true" />
        )}
        <h1 className="mt-4 text-xl font-semibold tracking-tight">
          {isNotFound ? "用户不存在" : "个人主页加载失败"}
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          {isNotFound
            ? `未找到用户 @${username}，请确认用户名是否正确。`
            : error instanceof Error
              ? error.message
              : "网络或服务暂时不可用，请稍后重试。"}
        </p>
        <div className="mt-6 flex items-center gap-3">
          {isNotFound ? (
            <Button asChild variant="outline">
              <Link to="/problems">返回题库</Link>
            </Button>
          ) : (
            <Button type="button" onClick={() => void refetch()} disabled={isFetching}>
              {isFetching ? "重试中…" : "重试"}
            </Button>
          )}
        </div>
      </motion.div>
    );
  }

  const { user, stats, languageStats, heatmap } = data;

  return (
    <div key={user.username} className="space-y-5">
      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 12 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: ENTRY_EASE }}
      >
        <ProfileHeader
          user={user}
          isOwnProfile={isOwnProfile}
          onEditProfile={isOwnProfile ? () => setSettingsOpen(true) : undefined}
          judgeMode={judgeMode}
          onJudgeModeChange={isOwnProfile ? setJudgeMode : undefined}
        />
      </motion.div>
      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 10 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: reduceMotion ? 0 : 0.07, ease: ENTRY_EASE }}
      >
        <ProfileMetricStrip stats={stats} />
      </motion.div>

      <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <motion.div
          initial={getEntryInitial(reduceMotion, { opacity: 0, y: 14 })}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: reduceMotion ? 0 : 0.14, ease: ENTRY_EASE }}
          className="min-w-0"
        >
          <ProfileHeatmap points={heatmap} />
        </motion.div>

        <aside className="space-y-5" aria-label="个人数据概览侧栏">
          <motion.div
            initial={getEntryInitial(reduceMotion, { opacity: 0, y: 14 })}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: reduceMotion ? 0 : 0.18, ease: ENTRY_EASE }}
          >
            <LanguageBreakdown languageStats={languageStats} />
          </motion.div>
          <motion.div
            initial={getEntryInitial(reduceMotion, { opacity: 0, y: 14 })}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: reduceMotion ? 0 : 0.24, ease: ENTRY_EASE }}
          >
            <SolvedOverviewCard stats={stats} isOwnProfile={isOwnProfile} />
          </motion.div>
        </aside>
      </div>

      {isOwnProfile && currentUser ? (
        <AccountSettingsDialog
          user={currentUser}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        />
      ) : null}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="个人主页加载中">
      <span className="sr-only">个人主页加载中…</span>
      <Card>
        <CardContent className="flex items-center gap-4 p-6">
          <Skeleton className="size-16 rounded-2xl" />
          <div className="flex-1 space-y-2.5">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
        </CardContent>
      </Card>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Card key={index}>
            <CardContent className="p-4">
              <Skeleton className="h-3.5 w-12" />
              <Skeleton className="mt-2 h-7 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-44" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-4 w-full max-w-xs" />
            <Skeleton className="h-28 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-24" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
