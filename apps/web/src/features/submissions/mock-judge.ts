import type { Problem } from "@/features/problems/types";
import type { Submission, SubmissionStatus, Verdict } from "./types";

const STORAGE_PREFIX = "modern-oj:mock-submission:";

export const MOCK_JUDGE_TIMING = {
  judgingAfterMs: 900,
  finishedAfterMs: 2400,
} as const;

export const MOCK_TOTAL_TESTS = 12;

export function mockSubmissionKey(id: string): string {
  return `${STORAGE_PREFIX}${id}`;
}

function newSubmissionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `mock-${crypto.randomUUID()}`;
  }
  return `mock-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createMockSubmission(
  problem: Problem,
  sourceCode: string,
  now: number = Date.now(),
): Submission {
  return {
    id: newSubmissionId(),
    problemId: problem.id,
    problemSlug: problem.slug,
    problemTitle: problem.title,
    language: "cpp20",
    sourceCode,
    status: "PENDING",
    verdict: null,
    passedCount: 0,
    totalCount: MOCK_TOTAL_TESTS,
    timeMs: null,
    memoryKb: null,
    compileLog: null,
    createdAt: new Date(now).toISOString(),
    finishedAt: null,
    mock: true,
  };
}

function isStatus(value: unknown): value is SubmissionStatus {
  return value === "PENDING" || value === "JUDGING" || value === "FINISHED";
}

function isVerdict(value: unknown): value is Verdict {
  return (
    value === "AC" ||
    value === "WA" ||
    value === "TLE" ||
    value === "MLE" ||
    value === "RE" ||
    value === "CE" ||
    value === "SE"
  );
}

function isSubmission(value: unknown): value is Submission {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    candidate.mock === true &&
    typeof candidate.id === "string" &&
    typeof candidate.problemId === "number" &&
    typeof candidate.problemSlug === "string" &&
    typeof candidate.problemTitle === "string" &&
    typeof candidate.sourceCode === "string" &&
    isStatus(candidate.status) &&
    (candidate.verdict === null || isVerdict(candidate.verdict)) &&
    typeof candidate.createdAt === "string"
  );
}

export function deriveMockSubmission(submission: Submission, now: number = Date.now()): Submission {
  if (submission.status === "FINISHED") {
    return submission;
  }

  const createdAt = Date.parse(submission.createdAt);
  if (Number.isNaN(createdAt)) {
    return submission;
  }

  const elapsed = Math.max(0, now - createdAt);

  if (elapsed < MOCK_JUDGE_TIMING.judgingAfterMs) {
    if (submission.status === "PENDING") {
      return submission;
    }
    return {
      ...submission,
      status: "PENDING",
      verdict: null,
      passedCount: 0,
      timeMs: null,
      memoryKb: null,
      finishedAt: null,
    };
  }

  if (elapsed < MOCK_JUDGE_TIMING.finishedAfterMs) {
    return {
      ...submission,
      status: "JUDGING",
      verdict: null,
      passedCount: 0,
      timeMs: null,
      memoryKb: null,
      finishedAt: null,
    };
  }

  const sourceLength = submission.sourceCode.length;

  return {
    ...submission,
    status: "FINISHED",
    verdict: "AC",
    passedCount: submission.totalCount,
    timeMs: 28 + (sourceLength % 23),
    memoryKb: 3072 + (sourceLength % 512),
    compileLog: null,
    finishedAt: new Date(createdAt + MOCK_JUDGE_TIMING.finishedAfterMs).toISOString(),
  };
}

export function saveMockSubmission(
  submission: Submission,
  storage: Pick<Storage, "setItem"> = window.localStorage,
): void {
  try {
    storage.setItem(mockSubmissionKey(submission.id), JSON.stringify(submission));
  } catch {
    // Mock persistence is best-effort.
  }
}

export function loadMockSubmission(
  id: string,
  storage: Pick<Storage, "getItem"> = window.localStorage,
): Submission | null {
  try {
    const raw = storage.getItem(mockSubmissionKey(id));
    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    return isSubmission(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
