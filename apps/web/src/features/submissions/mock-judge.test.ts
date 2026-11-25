import { describe, expect, it } from "vitest";

import { getProblemById } from "@/features/problems/mock-problems";
import {
  MOCK_JUDGE_TIMING,
  MOCK_TOTAL_TESTS,
  createMockSubmission,
  deriveMockSubmission,
  loadMockSubmission,
  mockSubmissionKey,
  saveMockSubmission,
} from "./mock-judge";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function requireProblem() {
  const problem = getProblemById(1);
  if (!problem) {
    throw new Error("seed problem missing");
  }
  return problem;
}

describe("mock judge", () => {
  const problem = requireProblem();
  const createdAt = Date.parse("2026-11-25T04:00:00Z");

  it("creates a pending submission marked as mock", () => {
    const submission = createMockSubmission(problem, "int main() {}", createdAt);

    expect(submission.id.startsWith("mock-")).toBe(true);
    expect(submission.status).toBe("PENDING");
    expect(submission.verdict).toBeNull();
    expect(submission.mock).toBe(true);
    expect(submission.totalCount).toBe(MOCK_TOTAL_TESTS);
    expect(submission.problemSlug).toBe(problem.slug);
  });

  it("progresses from pending to judging to finished AC", () => {
    const submission = createMockSubmission(problem, "int main() {}", createdAt);

    expect(deriveMockSubmission(submission, createdAt).status).toBe("PENDING");

    const judging = deriveMockSubmission(
      submission,
      createdAt + MOCK_JUDGE_TIMING.judgingAfterMs + 1,
    );
    expect(judging.status).toBe("JUDGING");
    expect(judging.verdict).toBeNull();

    const finished = deriveMockSubmission(
      submission,
      createdAt + MOCK_JUDGE_TIMING.finishedAfterMs + 1,
    );
    expect(finished.status).toBe("FINISHED");
    expect(finished.verdict).toBe("AC");
    expect(finished.passedCount).toBe(finished.totalCount);
    expect(finished.timeMs).not.toBeNull();
    expect(finished.memoryKb).not.toBeNull();
    expect(finished.finishedAt).not.toBeNull();
  });

  it("never regresses a finished submission", () => {
    const submission = createMockSubmission(problem, "int main() {}", createdAt);
    const finished = deriveMockSubmission(
      submission,
      createdAt + MOCK_JUDGE_TIMING.finishedAfterMs + 1,
    );

    expect(deriveMockSubmission(finished, createdAt + 999_999).status).toBe("FINISHED");
  });

  it("saves and loads submissions", () => {
    const storage = memoryStorage();
    const submission = createMockSubmission(problem, "int main() {}", createdAt);

    saveMockSubmission(submission, storage);
    expect(storage.getItem(mockSubmissionKey(submission.id))).not.toBeNull();
    expect(loadMockSubmission(submission.id, storage)).toEqual(submission);
  });

  it("ignores unknown or malformed records", () => {
    expect(loadMockSubmission("missing", memoryStorage())).toBeNull();
    expect(
      loadMockSubmission("bad", memoryStorage({ [mockSubmissionKey("bad")]: "{}" })),
    ).toBeNull();
  });
});
