import { useState } from "react";
import { PencilLine } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { PublicUser } from "@/lib/auth";
import { ENTRY_EASE, getEntryInitial, getStaggerDelay } from "@/lib/motion-preferences";
import { sanitizePlainText } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import type { JudgeMode } from "@/features/submissions/types";
import { Avatar } from "./avatar";
import { formatJoinDate } from "./profile-utils";

interface ProfileStats {
  totalSubmissions: number;
  acceptedSubmissions: number;
  solvedProblems: number;
  attemptedProblems: number;
}

export function JudgeModePillToggle({
  mode,
  onToggle,
}: {
  mode: JudgeMode;
  onToggle: (mode: JudgeMode) => void;
}) {
  const isIOI = mode === "ioi";
  const nextMode: JudgeMode = isIOI ? "icpc" : "ioi";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!isIOI}
      aria-label={`赛制切换：左 IOI 右 ICPC，当前 ${isIOI ? "IOI" : "ICPC"}，点击切换为 ${isIOI ? "ICPC" : "IOI"}`}
      title={
        isIOI
          ? "默认提交赛制：IOI（全部测试点均分给分），点击切换为 ICPC；不影响主页统计"
          : "默认提交赛制：ICPC（遇错即停，只显示答题状态），点击切换为 IOI；不影响主页统计"
      }
      onClick={() => onToggle(nextMode)}
      className={cn(
        "relative grid h-9 w-28 shrink-0 cursor-pointer grid-cols-2 items-center rounded-full border p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2",
        isIOI
          ? "border-blue-500/60 bg-blue-500/10 focus-visible:outline-blue-500"
          : "border-yellow-400/70 bg-yellow-400/10 focus-visible:outline-yellow-400",
      )}
      data-testid="profile-judge-mode-toggle"
    >
      <span
        aria-hidden="true"
        data-testid="judge-mode-thumb"
        className={cn(
          "pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-0.125rem)] rounded-full shadow-sm transition-transform duration-200 ease-out",
          isIOI ? "translate-x-0 bg-blue-500" : "translate-x-full bg-yellow-400",
        )}
      />
      <span
        className={cn(
          "relative z-10 text-center text-xs font-semibold transition-colors",
          isIOI ? "text-white" : "text-muted-foreground",
        )}
      >
        IOI
      </span>
      <span
        className={cn(
          "relative z-10 text-center text-xs font-semibold transition-colors",
          isIOI ? "text-muted-foreground" : "text-slate-950",
        )}
      >
        ICPC
      </span>
    </button>
  );
}

export function ProfileHeader({
  user,
  isOwnProfile,
  onEditProfile,
  judgeMode = "icpc",
  onJudgeModeChange,
}: {
  user: PublicUser;
  isOwnProfile: boolean;
  onEditProfile?: () => void;
  judgeMode?: JudgeMode;
  onJudgeModeChange?: (mode: JudgeMode) => void;
}) {
  const [bioExpanded, setBioExpanded] = useState(false);
  const reduceMotion = useReducedMotion();
  const safeDisplayName = sanitizePlainText(user.displayName) || user.username;
  const safeBio = sanitizePlainText(user.bio, { allowNewlines: true });
  const bioIsLong = safeBio.length > 120 || safeBio.split("\n").length > 3;

  return (
    <Card className="overflow-hidden">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <motion.div
              initial={getEntryInitial(reduceMotion, { opacity: 0, scale: 0.9 })}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, delay: reduceMotion ? 0 : 0.04, ease: ENTRY_EASE }}
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-2xl font-semibold text-primary sm:size-16"
            >
              <Avatar id={user.avatarId} name={safeDisplayName} />
            </motion.div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  <h1 className="truncate text-2xl font-semibold tracking-tight">
                    {safeDisplayName}
                  </h1>
                  {isOwnProfile ? <Badge variant="default">本人</Badge> : null}
                </div>
                <span className="text-sm text-muted-foreground">@{user.username}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                加入 Modern OJ 于 {formatJoinDate(user.createdAt)}
              </p>
              {safeBio ? (
                <div className="mt-3 max-w-2xl">
                  <p
                    data-testid="user-bio"
                    className={`text-sm whitespace-pre-line text-muted-foreground ${!bioExpanded && bioIsLong ? "line-clamp-3" : ""}`}
                  >
                    {safeBio}
                  </p>
                  {bioIsLong ? (
                    <button
                      type="button"
                      onClick={() => setBioExpanded((value) => !value)}
                      className="mt-1 text-xs text-primary hover:underline"
                    >
                      {bioExpanded ? "收起简介" : "展开简介"}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {isOwnProfile && (onJudgeModeChange || onEditProfile) ? (
            <div
              data-testid="profile-header-actions"
              className="flex shrink-0 items-center gap-3 self-start"
            >
              {onJudgeModeChange ? (
                <JudgeModePillToggle mode={judgeMode} onToggle={onJudgeModeChange} />
              ) : null}
              {onEditProfile ? (
                <Button type="button" variant="outline" size="sm" onClick={onEditProfile}>
                  <PencilLine className="size-3.5" aria-hidden="true" />
                  编辑资料
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export function ProfileMetricStrip({ stats }: { stats: ProfileStats }) {
  const reduceMotion = useReducedMotion();
  const metrics = [
    { label: "已解题", value: stats.solvedProblems },
    { label: "尝试过", value: stats.attemptedProblems },
    { label: "总提交", value: stats.totalSubmissions },
    { label: "通过提交", value: stats.acceptedSubmissions },
  ];

  return (
    <Card>
      <CardContent className="p-0">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border/60 sm:grid-cols-4">
          {metrics.map((metric, index) => (
            <div key={metric.label} className="bg-card">
              <motion.div
                initial={getEntryInitial(reduceMotion, { opacity: 0, y: 6 })}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: getStaggerDelay(reduceMotion, index, 0.04, 0.1),
                  ease: ENTRY_EASE,
                }}
              >
                <Metric label={metric.label} value={metric.value} />
              </motion.div>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-mono text-xl font-semibold tabular-nums sm:text-2xl">{value}</dd>
    </div>
  );
}
