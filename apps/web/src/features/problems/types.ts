export type Difficulty = "easy" | "medium" | "hard";

export interface SampleCase {
  input: string;
  output: string;
  explanation?: string;
}

export interface Problem {
  id: number;
  code: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  tags: string[];
  statementMd: string;
  samples: SampleCase[];
  timeLimitMs: number;
  memoryLimitMb: number;
  starterCode: string;
}

export const difficultyLabels: Record<Difficulty, string> = {
  easy: "简单",
  medium: "中等",
  hard: "困难",
};
