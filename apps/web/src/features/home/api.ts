import type { components } from "@/lib/api-contract.gen";
import { apiRequest } from "@/lib/api";

export type JudgeActivityResponse = components["schemas"]["JudgeActivityResponse"];
export type JudgeActivityBucket = components["schemas"]["JudgeActivityBucket"];

export function getJudgeActivity(signal?: AbortSignal): Promise<JudgeActivityResponse> {
  return apiRequest<JudgeActivityResponse>("/api/v1/stats/judge-activity", { signal });
}
