import { apiRequest } from "@/lib/api";
import type { Difficulty, ProblemDetail, ProblemListResponse } from "./types";

export interface ListProblemsParams {
  query: string;
  difficulty: Difficulty | "all";
  tags: string[];
  page: number;
  pageSize: number;
}

async function fetchProblems(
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
  for (const tag of params.tags) search.append("tag", tag);

  return apiRequest<ProblemListResponse>(`/api/v1/problems?${search.toString()}`, { signal });
}

export async function listProblems(
  params: ListProblemsParams,
  signal?: AbortSignal,
): Promise<ProblemListResponse> {
  const result = await fetchProblems(params, signal);
  if (params.tags.length < 2 || result.appliedTags) return result;

  // 旧 API 只应用第一个标签。仅在能取得完整候选集时本地求交集，不能对单页做筛选。
  let candidates = result;
  if (result.items.length !== result.total && result.total <= 50) {
    candidates = await fetchProblems({ ...params, page: 1, pageSize: 50 }, signal);
  }
  if (candidates.items.length !== candidates.total)
    throw new Error("请更新题库服务以支持多标签筛选");
  const matches = candidates.items.filter((item) =>
    params.tags.every((tag) => item.tags.includes(tag)),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    ...result,
    appliedTags: params.tags,
    items: matches.slice(start, start + params.pageSize),
    total: matches.length,
    totalPages: Math.max(1, Math.ceil(matches.length / params.pageSize)),
    solvedCount: matches.filter((item) => item.userStatus === "SOLVED").length,
  };
}

export function getProblem(slug: string, signal?: AbortSignal): Promise<ProblemDetail> {
  return apiRequest<ProblemDetail>(`/api/v1/problems/${encodeURIComponent(slug)}`, { signal });
}

// 兼容尚未重启的旧 API。只补查一次完整的小题库，避免为统计标签遍历大量分页。
export async function loadLegacyTagCounts(signal?: AbortSignal) {
  const { items, total } = await listProblems(
    { query: "", difficulty: "all", tags: [], page: 1, pageSize: 50 },
    signal,
  );
  if (items.length !== total) return null;
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const tag of new Set(item.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
}
