import type { components } from "@/lib/api-contract.gen";

export type Difficulty = components["schemas"]["Difficulty"];
export type UserProblemStatus = components["schemas"]["UserProblemStatus"];
export type SampleCase = components["schemas"]["SampleCase"];
export type ProblemSummary = components["schemas"]["ProblemSummary"];
export type ProblemDetail = components["schemas"]["ProblemDetail"];
export type ProblemListResponse = components["schemas"]["ProblemListResponse"];

export const difficultyLabels: Record<Difficulty, string> = {
  easy: "简单",
  medium: "中等",
  hard: "困难",
};

export const PROBLEM_PAGE_SIZE = 6;
