export type Verdict = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "SE";

export type SubmissionStatus = "PENDING" | "JUDGING" | "FINISHED";

export type Language = "cpp20";

export interface Submission {
  id: string;
  problemId: number;
  problemSlug: string;
  problemTitle: string;
  language: Language;
  sourceCode: string;
  status: SubmissionStatus;
  verdict: Verdict | null;
  passedCount: number;
  totalCount: number;
  timeMs: number | null;
  memoryKb: number | null;
  compileLog: string | null;
  createdAt: string;
  finishedAt: string | null;
  mock: true;
}
