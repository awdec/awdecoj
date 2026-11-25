import { apiRequest } from "@/lib/api";
import type { CreateSubmissionResponse, Submission } from "./types";

export function createSubmission(
  input: { problemId: number; sourceCode: string },
  signal?: AbortSignal,
): Promise<CreateSubmissionResponse> {
  return apiRequest<CreateSubmissionResponse>("/api/v1/submissions", {
    method: "POST",
    body: JSON.stringify({
      problemId: input.problemId,
      language: "cpp20",
      sourceCode: input.sourceCode,
    }),
    signal,
  });
}

export function getSubmission(id: string, signal?: AbortSignal): Promise<Submission> {
  return apiRequest<Submission>(`/api/v1/submissions/${encodeURIComponent(id)}`, { signal });
}
