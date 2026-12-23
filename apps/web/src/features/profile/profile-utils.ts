import type { Language } from "@/features/submissions/types";
import { languageLabels } from "@/features/submissions/types";

export interface LanguageBreakdownItem {
  language: Language;
  label: string;
  count: number;
  percent: number;
}

export function computePercent(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 100);
}

export function getLanguageBreakdown(
  stats: readonly { language: Language; count: number }[],
): LanguageBreakdownItem[] {
  const total = stats.reduce((sum, item) => sum + Math.max(0, item.count), 0);
  return stats.map((item) => ({
    language: item.language,
    label: languageLabels[item.language] ?? item.language,
    count: item.count,
    percent: total > 0 ? Math.round((item.count / total) * 100) : 0,
  }));
}

export function formatJoinDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export interface HeatmapActivitySummary {
  currentStreak: number;
  longestStreak: number;
  last30DaysCount: number;
}

// 按 UTC 日期计算连续活跃与近 30 天提交，与热力图格子的日期口径保持一致。
export function computeHeatmapActivity(
  points: readonly { date: string; count: number }[],
  referenceDate: Date = new Date(),
): HeatmapActivitySummary {
  const countsByDate = new Map<string, number>();
  for (const point of points) {
    countsByDate.set(point.date, (countsByDate.get(point.date) ?? 0) + point.count);
  }

  const todayUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const dayMs = 86_400_000;

  let last30DaysCount = 0;
  for (let offset = 0; offset < 30; offset += 1) {
    const key = formatUtcDate(new Date(todayUtc - offset * dayMs));
    last30DaysCount += countsByDate.get(key) ?? 0;
  }

  let longestStreak = 0;
  for (const [key, count] of countsByDate) {
    if (count <= 0) continue;
    const time = Date.parse(`${key}T00:00:00Z`);
    if (Number.isNaN(time)) continue;
    // 只从连续段起点开始累加，避免 O(n²) 重算。
    const prevKey = formatUtcDate(new Date(time - dayMs));
    if ((countsByDate.get(prevKey) ?? 0) > 0) continue;
    let run = 0;
    let cursor = time;
    while ((countsByDate.get(formatUtcDate(new Date(cursor))) ?? 0) > 0) {
      run += 1;
      cursor += dayMs;
    }
    if (run > longestStreak) longestStreak = run;
  }

  // 今天还没提交时允许连续段截至昨天（当天尚未结束不清零）。
  const todayKey = formatUtcDate(new Date(todayUtc));
  const todayActive = (countsByDate.get(todayKey) ?? 0) > 0;
  let currentStreak = 0;
  let cursor = todayActive ? todayUtc : todayUtc - dayMs;
  while ((countsByDate.get(formatUtcDate(new Date(cursor))) ?? 0) > 0) {
    currentStreak += 1;
    cursor -= dayMs;
  }

  return { currentStreak, longestStreak, last30DaysCount };
}

export function heatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 7) return 3;
  return 4;
}

export function heatCellClass(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 0:
      return "bg-muted/70";
    case 1:
      return "bg-primary/25";
    case 2:
      return "bg-primary/50";
    case 3:
      return "bg-primary/75";
    case 4:
      return "bg-primary";
  }
}

export interface HeatmapDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapCalendar {
  weeks: (HeatmapDay | null)[][];
  monthLabels: { weekIndex: number; label: string }[];
  totalCount: number;
  activeDays: number;
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// 数据库 date_trunc('day', created_at) 在会话时区（容器默认 UTC）下聚合，
// 这里同样使用 UTC 日期键，保证格子日期与后端返回的 date 字符串一一对应。
export function buildHeatmapCalendar(
  points: readonly { date: string; count: number }[],
  referenceDate: Date = new Date(),
  totalDays = 365,
): HeatmapCalendar {
  const countsByDate = new Map<string, number>();
  for (const point of points) {
    countsByDate.set(point.date, point.count);
  }

  const endDay = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const startDay = endDay - (totalDays - 1) * 86_400_000;
  const startWeekday = (new Date(startDay).getUTCDay() + 6) % 7; // 周一作为每周起始

  const cells: (HeatmapDay | null)[] = [];
  for (let pad = 0; pad < startWeekday; pad += 1) {
    cells.push(null);
  }
  for (let offset = 0; offset < totalDays; offset += 1) {
    const key = formatUtcDate(new Date(startDay + offset * 86_400_000));
    const count = countsByDate.get(key) ?? 0;
    cells.push({ date: key, count, level: heatLevel(count) });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: (HeatmapDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const monthLabels: { weekIndex: number; label: string }[] = [];
  let lastMonth = -1;
  let lastLabelWeek = -10;
  weeks.forEach((week, weekIndex) => {
    // 只在本周包含某月 1 号（或最末周首次遇到新月）时打标签，避免窗口首尾两个同月标签。
    const monthStart = week.find((cell) => cell !== null && cell.date.endsWith("-01"));
    const anchor =
      monthStart ??
      (weekIndex === weeks.length - 1 ? week.find((cell) => cell !== null) : undefined);
    if (!anchor) return;
    const month = Number(anchor.date.slice(5, 7));
    // 相邻月份标签至少隔 3 列，且避开最后不足 3 列的窄边，防止文字重叠或超出末尾。
    const tooCloseToPrev = weekIndex - lastLabelWeek < 3;
    const nearRightEdge = weeks.length - weekIndex < 3;
    if (month !== lastMonth && !tooCloseToPrev && !nearRightEdge) {
      monthLabels.push({ weekIndex, label: `${month}月` });
      lastLabelWeek = weekIndex;
    }
    if (monthStart) {
      lastMonth = month;
    }
  });

  const validCells = cells.filter((cell): cell is HeatmapDay => cell !== null);
  return {
    weeks,
    monthLabels,
    totalCount: validCells.reduce((sum, cell) => sum + cell.count, 0),
    activeDays: validCells.filter((cell) => cell.count > 0).length,
  };
}
