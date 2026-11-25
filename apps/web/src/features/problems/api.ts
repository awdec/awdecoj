import { apiRequest } from "@/lib/api";
import type { Difficulty, ProblemDetail, ProblemListResponse } from "./types";

export interface ListProblemsParams {
  query: string;
  difficulty: Difficulty | "all";
  tag: string | "all";
  page: number;
  pageSize: number;
}

export function listProblems(
  params: ListProblemsParams,
  signal?: AbortSignal,
): Promise<ProblemListResponse> {
  const search = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  });

  if (params.query.trim()) {
    search.set("q", params.query.trim());
  }
  if (params.difficulty !== "all") {
    search.set("difficulty", params.difficulty);
  }
  if (params.tag !== "all") {
    search.set("tag", params.tag);
  }

  return apiRequest<ProblemListResponse>(`/api/v1/problems?${search.toString()}`, { signal });
}

export function getProblem(slug: string, signal?: AbortSignal): Promise<ProblemDetail> {
  return apiRequest<ProblemDetail>(`/api/v1/problems/${encodeURIComponent(slug)}`, { signal });
}
