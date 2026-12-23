import { describe, expect, it } from "vitest";

import {
  buildHeatmapCalendar,
  computeHeatmapActivity,
  computePercent,
  getLanguageBreakdown,
  heatLevel,
} from "./profile-utils";

describe("computeHeatmapActivity", () => {
  it("computes 30-day count, current streak and longest streak on UTC days", () => {
    const ref = new Date("2026-12-23T18:00:00Z");
    const res = computeHeatmapActivity(
      [
        { date: "2026-12-22", count: 2 },
        { date: "2026-12-21", count: 1 },
        { date: "2026-12-20", count: 3 },
        { date: "2026-12-18", count: 1 },
        { date: "2026-12-01", count: 2 },
      ],
      ref,
    );
    expect(res.last30DaysCount).toBe(9);
    // 今天（12-23）暂无提交，但连续段允许截至昨天 12-22，往前连到 12-20 共 3 天。
    expect(res.currentStreak).toBe(3);
    expect(res.longestStreak).toBe(3);
  });

  it("returns zeros when there is no activity", () => {
    expect(computeHeatmapActivity([], new Date("2026-12-23T00:00:00Z"))).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      last30DaysCount: 0,
    });
  });
});

describe("computePercent", () => {
  it("rounds ratios and avoids division by zero", () => {
    expect(computePercent(1, 3)).toBe(33);
    expect(computePercent(2, 3)).toBe(67);
    expect(computePercent(0, 5)).toBe(0);
    expect(computePercent(0, 0)).toBeNull();
  });
});

describe("getLanguageBreakdown", () => {
  it("maps language labels and computes shares", () => {
    const items = getLanguageBreakdown([
      { language: "cpp20", count: 3 },
      { language: "python3", count: 1 },
    ]);
    expect(items).toEqual([
      { language: "cpp20", label: "C++20", count: 3, percent: 75 },
      { language: "python3", label: "Python 3", count: 1, percent: 25 },
    ]);
    expect(getLanguageBreakdown([])).toEqual([]);
  });
});

describe("heatLevel", () => {
  it("buckets activity counts", () => {
    expect([0, 1, 3, 5, 20].map(heatLevel)).toEqual([0, 1, 2, 3, 4]);
    expect(heatLevel(-1)).toBe(0);
  });
});

describe("buildHeatmapCalendar", () => {
  it("aligns weeks to Monday, exposes month labels and counts matched cells only", () => {
    // 2026-12-23 是周三；起始日期往前推 totalDays-1 天后对齐到周一。
    const cal = buildHeatmapCalendar(
      [
        { date: "2026-12-23", count: 4 },
        { date: "2026-12-22", count: 1 },
        { date: "2020-01-01", count: 99 }, // 超出窗口，不计入可见统计
      ],
      new Date("2026-12-23T12:00:00Z"),
      30,
    );
    expect(cal.totalCount).toBe(5);
    expect(cal.activeDays).toBe(2);
    expect(cal.weeks.length).toBeGreaterThanOrEqual(4);
    for (const week of cal.weeks) {
      expect(week).toHaveLength(7);
    }
    expect(cal.monthLabels.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < cal.monthLabels.length; i += 1) {
      const prev = cal.monthLabels[i - 1];
      const curr = cal.monthLabels[i];
      expect(prev && curr && curr.weekIndex - prev.weekIndex >= 3).toBe(true);
    }
    const allCells = cal.weeks.flat().filter(Boolean);
    const lastCell = allCells[allCells.length - 1];
    expect(lastCell?.date).toBe("2026-12-23");
    expect(lastCell?.count).toBe(4);
  });
});
