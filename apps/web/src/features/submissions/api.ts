import { apiRequest } from "@/lib/api";
import type {
  CreateSubmissionRequest,
  CreateSubmissionResponse,
  JudgeMode,
  Language,
  SampleRunRequest,
  SampleRunResponse,
  Submission,
  SubmissionListResponse,
  Verdict,
} from "./types";

export interface CreateSubmissionInput {
  problemId: number;
  sourceCode: string;
  language?: CreateSubmissionRequest["language"];
  judgeMode?: JudgeMode;
}

export interface ListSubmissionsParams {
  page: number;
  pageSize: number;
  problemSlug?: string;
  problemQuery?: string;
  username?: string;
  verdict?: Verdict | "all";
  language?: Language | "all";
  scope?: "mine" | "all";
}

export function createSubmission(
  input: CreateSubmissionInput,
  signal?: AbortSignal,
): Promise<CreateSubmissionResponse> {
  const payload: CreateSubmissionRequest = {
    problemId: input.problemId,
    language: input.language ?? "cpp20",
    sourceCode: input.sourceCode,
  };
  if (input.judgeMode) {
    payload.judgeMode = input.judgeMode;
  }
  return apiRequest<CreateSubmissionResponse>("/api/v1/submissions", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function getSubmission(id: string, signal?: AbortSignal): Promise<Submission> {
  return apiRequest<Submission>(`/api/v1/submissions/${encodeURIComponent(id)}`, { signal });
}

export function listSubmissions(
  params: ListSubmissionsParams,
  signal?: AbortSignal,
): Promise<SubmissionListResponse> {
  const search = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.problemSlug?.trim()) {
    search.set("problemSlug", params.problemSlug.trim());
  }
  if (params.problemQuery?.trim()) {
    search.set("problemQuery", params.problemQuery.trim());
  }
  if (params.username?.trim()) {
    search.set("username", params.username.trim());
  }
  if (params.verdict && params.verdict !== "all") {
    search.set("verdict", params.verdict);
  }
  if (params.language && params.language !== "all") {
    search.set("language", params.language);
  }
  if (params.scope === "all") {
    search.set("scope", "all");
  }
  return apiRequest<SubmissionListResponse>(`/api/v1/submissions?${search.toString()}`, { signal });
}

export function createSampleRun(
  slug: string,
  payload: SampleRunRequest,
  signal?: AbortSignal,
): Promise<SampleRunResponse> {
  return apiRequest<SampleRunResponse>(`/api/v1/problems/${encodeURIComponent(slug)}/run-samples`, {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function getSampleRun(id: string, signal?: AbortSignal): Promise<SampleRunResponse> {
  return apiRequest<SampleRunResponse>(`/api/v1/sample-runs/${encodeURIComponent(id)}`, {
    signal,
  });
}
