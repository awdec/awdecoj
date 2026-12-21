import type { Difficulty, ProblemSummary } from "@/features/problems/types";

export const RECOMMENDATION_COUNT = 5;
export const RECENT_SUBMISSION_COUNT = 5;
export const DRAFT_COUNT = 4;

// Untouched problems first, easiest first, so the next step is always within reach.
const difficultyRank: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

export function pickRecommendations(
  problems: ProblemSummary[],
  limit = RECOMMENDATION_COUNT,
): ProblemSummary[] {
  return problems
    .filter((problem) => problem.userStatus === "UNTRIED")
    .sort((a, b) => difficultyRank[a.difficulty] - difficultyRank[b.difficulty])
    .slice(0, limit);
}

export function greeting(hour: number): string {
  if (hour < 5) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
