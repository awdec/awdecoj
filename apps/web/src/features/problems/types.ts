export type Difficulty = "easy" | "medium" | "hard";

export interface SampleCase {
  input: string;
  output: string;
}

export interface ProblemSummary {
  id: number;
  code: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  tags: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
  sampleCount: number;
}

export interface ProblemDetail {
  id: number;
  code: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  tags: string[];
  statementMd: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  samples: SampleCase[];
}

export interface ProblemListResponse {
  items: ProblemSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  tags: string[];
  difficultyCounts: Record<Difficulty, number>;
}

export const difficultyLabels: Record<Difficulty, string> = {
  easy: "简单",
  medium: "中等",
  hard: "困难",
};

export const PROBLEM_PAGE_SIZE = 6;
