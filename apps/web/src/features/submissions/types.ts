export type Verdict = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "SE";

export type SubmissionStatus = "PENDING" | "JUDGING" | "FINISHED";

export type Language = "cpp20";

export interface SubmissionProblem {
  id: number;
  code: string;
  slug: string;
  title: string;
}

export interface Submission {
  id: string;
  problem: SubmissionProblem;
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
}

export interface CreateSubmissionResponse {
  submissionId: string;
  status: SubmissionStatus;
}
