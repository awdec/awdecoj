import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiRequestError } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { CheckInFortune, DailyCheckInResponse } from "./api";
import { createDailyCheckIn, getDailyCheckIn } from "./api";

const LOCAL_DATE_REFRESH_MS = 30_000;
const CHECK_IN_REFETCH_MS = 60_000;

const fortuneClasses: Record<CheckInFortune, string> = {
  吉: "text-green-700 dark:text-green-300",
  大吉: "text-green-900 dark:text-green-100",
  凶: "text-slate-500 dark:text-slate-400",
  大凶: "text-slate-800 dark:text-slate-200",
};

type CheckInQueryState = {
  data: DailyCheckInResponse | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
};

function detectBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function browserLocalDate(date: Date, timeZone: string): string {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  }
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function useBrowserLocalDate(timeZone: string): string {
  const [localDate, setLocalDate] = useState(() => browserLocalDate(new Date(), timeZone));

  useEffect(() => {
    const update = () => {
      const next = browserLocalDate(new Date(), timeZone);
      setLocalDate((current) => (current === next ? current : next));
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        update();
      }
    };
    const interval = window.setInterval(update, LOCAL_DATE_REFRESH_MS);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [timeZone]);

  return localDate;
}

export function DailyCheckInCard({ timeZone: timeZoneProp }: { timeZone?: string }) {
  const timeZone = timeZoneProp ?? detectBrowserTimeZone();
  return <DailyCheckInCardForZone key={timeZone} timeZone={timeZone} />;
}

function DailyCheckInCardForZone({ timeZone }: { timeZone: string }) {
  const localDate = useBrowserLocalDate(timeZone);
  const queryKey = ["daily-check-in", timeZone, localDate] as const;
  const checkInQuery = useQuery({
    queryKey,
    queryFn: ({ signal }) => getDailyCheckIn(timeZone, signal),
    refetchOnWindowFocus: true,
    refetchInterval: CHECK_IN_REFETCH_MS,
  });
  const serverDate = checkInQuery.data?.checkInDate ?? "pending";
  // Either clock crossing remounts the content and isolates its mutation state.
  return (
    <DailyCheckInCardContent
      key={`${localDate}:${serverDate}`}
      timeZone={timeZone}
      queryKey={queryKey}
      checkInQuery={checkInQuery}
    />
  );
}

function DailyCheckInCardContent({
  timeZone,
  queryKey,
  checkInQuery,
}: {
  timeZone: string;
  queryKey: readonly string[];
  checkInQuery: CheckInQueryState;
}) {
  const queryClient = useQueryClient();
  const checkInMutation = useMutation({
    mutationFn: () => createDailyCheckIn(timeZone),
    onSuccess: async () => {
      // Keep the mutation pending until the authoritative GET finishes. A late response
      // only invalidates its own key and never writes stale data into a newer day.
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  // The client date only namespaces and refreshes queries. The server stays authoritative
  // for checkInDate so clock skew cannot leave the card in a permanent loading state.
  // A completed POST is authoritative for its day even if the follow-up GET fails.
  const draw = checkInMutation.data;
  const status =
    checkInQuery.isError && draw?.today && draw.checkInDate === checkInQuery.data?.checkInDate
      ? draw
      : checkInQuery.data;
  const conflict =
    checkInMutation.error instanceof ApiRequestError && checkInMutation.error.status === 409;
  const today = status?.today ?? null;
  const showMutationError = checkInMutation.isError && !today && !conflict;
  const mutationErrorMessage =
    checkInMutation.error instanceof ApiRequestError
      ? checkInMutation.error.status === 429
        ? "操作过于频繁，请稍后再试。"
        : checkInMutation.error.status === 401
          ? "登录状态已过期，请重新登录。"
          : "打卡失败，请稍后重试。"
      : "打卡失败，请稍后重试。";
  const buttonLabel = checkInMutation.isPending
    ? "打卡中…"
    : today || conflict
      ? "今日已打卡"
      : showMutationError
        ? "重试打卡"
        : "立即打卡";

  return (
    <Card className="flex min-h-0 flex-col">
      <CardHeader className="shrink-0 p-4 pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="size-4 text-primary" aria-hidden="true" />
          每日打卡
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 pt-0">
        {checkInQuery.isPending ? (
          <p className="grid min-h-40 flex-1 place-items-center text-sm text-muted-foreground">
            加载中…
          </p>
        ) : checkInQuery.isError && !status ? (
          <div className="grid min-h-40 flex-1 place-items-center gap-3 text-center">
            <p role="alert" className="text-sm text-destructive">
              打卡记录加载失败，请重试。
            </p>
            <Button variant="outline" size="sm" onClick={() => void checkInQuery.refetch()}>
              重新加载
            </Button>
          </div>
        ) : status ? (
          <>
            {checkInQuery.isError ? (
              <div
                role="alert"
                className="flex shrink-0 items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive"
              >
                <span>状态刷新失败，当前显示上次结果。</span>
                <button
                  type="button"
                  className="shrink-0 underline hover:no-underline"
                  onClick={() => void checkInQuery.refetch()}
                >
                  重试
                </button>
              </div>
            ) : null}
            <dl className="grid shrink-0 grid-cols-2 gap-3">
              <div className="rounded-lg bg-muted/40 px-3 py-2">
                <dt className="text-xs text-muted-foreground">总打卡天数</dt>
                <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {status.totalDays}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">天</span>
                </dd>
              </div>
              <div className="rounded-lg bg-muted/40 px-3 py-2">
                <dt className="text-xs text-muted-foreground">连续打卡天数</dt>
                <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {status.streakDays}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">天</span>
                </dd>
              </div>
            </dl>

            <div
              className="flex min-h-28 flex-1 flex-col justify-center rounded-lg border border-border/70 bg-muted/15 p-3"
              aria-live="polite"
              aria-atomic="true"
            >
              {today ? (
                <div className="flex flex-col items-center gap-2.5 text-center">
                  <div className="flex items-center justify-center gap-1">
                    <span className="text-sm font-medium text-muted-foreground">今日运势：</span>
                    <span
                      data-testid="daily-check-in-fortune"
                      className={cn(
                        "text-5xl leading-none font-calligraphy tracking-wider",
                        fortuneClasses[today.fortune],
                      )}
                    >
                      {today.fortune}
                    </span>
                  </div>
                  <figure aria-label="今日语录">
                    <blockquote className="text-sm leading-6">「{today.quote.content}」</blockquote>
                    <figcaption className="mt-1 text-xs text-muted-foreground">
                      —— {today.quote.source}
                    </figcaption>
                  </figure>
                </div>
              ) : (
                <p className="text-center text-sm leading-6 text-muted-foreground">
                  {conflict
                    ? "按当前时区计算，今天已在其他时区打过卡。请明天再来。"
                    : checkInMutation.isPending
                      ? "正在记录打卡并抽取今日签语…"
                      : "今天还没有打卡。点击后记录一天，并抽取签结果与语录。"}
                </p>
              )}
            </div>

            <div className="shrink-0 space-y-2">
              <Button
                type="button"
                size="lg"
                className="w-full"
                disabled={checkInMutation.isPending || today !== null || conflict}
                onClick={() => checkInMutation.mutate()}
              >
                {checkInMutation.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : today || conflict ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Sparkles aria-hidden="true" />
                )}
                {buttonLabel}
              </Button>
              {showMutationError ? (
                <p role="alert" className="text-center text-xs text-destructive">
                  {mutationErrorMessage}
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
