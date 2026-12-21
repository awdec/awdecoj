import { describe, expect, it } from "vitest";

import type { JudgeActivityBucket } from "./api";
import { greeting, pickRecommendations } from "./recommend";
import { localHour, pulseSeries, totals } from "./pulse-math";
import type { ProblemSummary } from "@/features/problems/types";

function problem(
  id: number,
  difficulty: ProblemSummary["difficulty"],
  userStatus: ProblemSummary["userStatus"],
): ProblemSummary {
  return {
    id,
    code: `P${id}`,
    slug: `p-${id}`,
    title: `题目 ${id}`,
    difficulty,
    tags: [],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    sampleCount: 1,
    userStatus,
  } as ProblemSummary;
}

describe("pickRecommendations", () => {
  it("offers only untouched problems, easiest first", () => {
    const picked = pickRecommendations([
      problem(1, "hard", "UNTRIED"),
      problem(2, "easy", "SOLVED"),
      problem(3, "medium", "ATTEMPTED"),
      problem(4, "easy", "UNTRIED"),
      problem(5, "medium", "UNTRIED"),
    ]);
    expect(picked.map((p) => p.id)).toEqual([4, 5, 1]);
  });

  it("honours the limit", () => {
    const picked = pickRecommendations(
      [1, 2, 3, 4, 5].map((id) => problem(id, "easy", "UNTRIED")),
      2,
    );
    expect(picked).toHaveLength(2);
  });
});

describe("greeting", () => {
  it("follows the time of day", () => {
    expect(greeting(2)).toBe("夜深了");
    expect(greeting(9)).toBe("早上好");
    expect(greeting(15)).toBe("下午好");
    expect(greeting(20)).toBe("晚上好");
  });
});

describe("judge pulse helpers", () => {
  const buckets: JudgeActivityBucket[] = [
    { hour: "2026-11-26T10:00:00Z", finished: 0, accepted: 0 },
    { hour: "2026-11-26T11:00:00Z", finished: 4, accepted: 1 },
    { hour: "2026-11-26T12:00:00Z", finished: 16, accepted: 9 },
  ];

  it("uses one linear scale and a weighted pass rate for both series", () => {
    const { points, peak, rate } = pulseSeries(buckets);
    expect(points.map((p) => p.finishedY)).toEqual([104, 80, 8]);
    expect(points.map((p) => p.acceptedY)).toEqual([104, 98, 50]);
    expect(peak?.finished).toBe(16);
    expect(rate).toBe("50.0%");
  });

  it("does not invent a peak or rate when there are no judgments", () => {
    for (const input of [[], buckets.slice(0, 1)]) {
      const { points, peak, rate } = pulseSeries(input);
      expect(rate).toBe("—");
      expect(peak).toBeUndefined();
      expect(points.every((p) => Number.isFinite(p.x) && p.finishedY === 104)).toBe(true);
    }
  });

  it("sums totals and renders hours in local time", () => {
    expect(totals(buckets)).toEqual({ finished: 20, accepted: 10 });
    const expected = new Date("2026-11-26T12:00:00Z").toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    expect(localHour("2026-11-26T12:00:00Z")).toBe(expected);
    expect(localHour("not a date")).toBe("--:--");
  });
});
