import { useEffect, useMemo, useRef } from "react";
import { CalendarDays } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ENTRY_EASE } from "@/lib/motion-preferences";
import { buildHeatmapCalendar, computeHeatmapActivity, heatCellClass } from "./profile-utils";

interface HeatmapPoint {
  date: string;
  count: number;
}

export function ProfileHeatmap({ points }: { points: HeatmapPoint[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const calendar = useMemo(() => buildHeatmapCalendar(points), [points]);
  const activity = useMemo(() => computeHeatmapActivity(points), [points]);

  // 窄屏横向溢出时默认停在最右侧（最近一周），避免用户先看到一年前的空白格子。
  useEffect(() => {
    const node = scrollRef.current;
    if (node && node.scrollWidth > node.clientWidth) {
      node.scrollLeft = node.scrollWidth;
    }
  }, [calendar]);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-5 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="size-4 text-primary" aria-hidden="true" />近 365 天提交热力图
        </CardTitle>
        <span className="text-xs text-muted-foreground">
          共 {calendar.totalCount} 次提交 · 活跃 {calendar.activeDays} 天
        </span>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-4 p-5 pt-1">
        {/* 在滚动容器外做 clipPath 时间轴展开，避免窄屏停在右侧时延迟显现。 */}
        <motion.div
          initial={reduceMotion ? false : { opacity: 0.65, clipPath: "inset(0 100% 0 0)" }}
          animate={{ opacity: 1, clipPath: "inset(0 0% 0 0)" }}
          transition={{ duration: 0.48, delay: reduceMotion ? 0 : 0.18, ease: ENTRY_EASE }}
          className="w-full"
        >
          <div ref={scrollRef} className="w-full overflow-x-auto pb-1">
            <div className="inline-block min-w-full pr-2">
              {/* 列步进为 13px（10px 格子 + 3px 间距）；星期列 12px 加 6px 间距，左偏移共 18px */}
              <div
                className="relative mb-1.5 ml-[18px] h-4 text-[11px] leading-4 text-muted-foreground"
                style={{ width: `${calendar.weeks.length * 13}px` }}
                aria-hidden="true"
              >
                {calendar.monthLabels.map((item) => (
                  <span
                    key={`${item.weekIndex}-${item.label}`}
                    style={{ left: `${item.weekIndex * 13}px` }}
                    className="absolute top-0 whitespace-nowrap"
                  >
                    {item.label}
                  </span>
                ))}
              </div>
              <div className="flex gap-1.5">
                <div
                  className="grid w-3 shrink-0 grid-rows-7 gap-[3px] text-[10px] leading-[10px] text-muted-foreground"
                  aria-hidden="true"
                >
                  <span className="row-start-1">一</span>
                  <span className="row-start-3">三</span>
                  <span className="row-start-5">五</span>
                  <span className="row-start-7">日</span>
                </div>
                <div
                  className="grid grid-flow-col grid-rows-7 gap-[3px]"
                  role="group"
                  aria-label="近 365 天提交热力图，每个格子可用鼠标悬停或键盘聚焦查看当日提交数"
                >
                  {calendar.weeks.flatMap((week, weekIdx) =>
                    week.map((cell, dayIdx) =>
                      cell ? (
                        <Tooltip key={cell.date}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={`${cell.date}：${cell.count} 次提交`}
                              className={`size-2.5 rounded-[2px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${heatCellClass(cell.level)}`}
                            />
                          </TooltipTrigger>
                          <TooltipContent>
                            {cell.date}：{cell.count} 次提交
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <span
                          key={`pad-${weekIdx}-${dayIdx}`}
                          aria-hidden="true"
                          className="size-2.5"
                        />
                      ),
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        <dl className="grid grid-cols-3 divide-x divide-border/60 rounded-lg border border-border/50 bg-muted/25 py-3 text-center">
          <div className="px-2">
            <dt className="text-xs text-muted-foreground">近 30 天提交</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {activity.last30DaysCount}
            </dd>
          </div>
          <div className="px-2">
            <dt className="text-xs text-muted-foreground">当前连续活跃</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {activity.currentStreak}
              <span className="ml-0.5 font-sans text-xs font-normal text-muted-foreground">天</span>
            </dd>
          </div>
          <div className="px-2">
            <dt className="text-xs text-muted-foreground">最长连续活跃</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {activity.longestStreak}
              <span className="ml-0.5 font-sans text-xs font-normal text-muted-foreground">天</span>
            </dd>
          </div>
        </dl>

        <div className="flex justify-end text-[11px] text-muted-foreground">
          <span className="flex shrink-0 items-center gap-1.5">
            <span>少</span>
            <span className="size-2.5 rounded-[2px] bg-muted/70" />
            <span className="size-2.5 rounded-[2px] bg-primary/25" />
            <span className="size-2.5 rounded-[2px] bg-primary/50" />
            <span className="size-2.5 rounded-[2px] bg-primary/75" />
            <span className="size-2.5 rounded-[2px] bg-primary" />
            <span>多</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
