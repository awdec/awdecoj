import type { components } from "@/lib/api-contract.gen";
import { apiRequest } from "@/lib/api";

export type JudgeActivityResponse = components["schemas"]["JudgeActivityResponse"];
export type JudgeActivityBucket = components["schemas"]["JudgeActivityBucket"];
export type DailyCheckInResponse = components["schemas"]["DailyCheckInResponse"];
export type CheckInFortune = components["schemas"]["CheckInFortune"];

export function getJudgeActivity(signal?: AbortSignal): Promise<JudgeActivityResponse> {
  return apiRequest<JudgeActivityResponse>("/api/v1/stats/judge-activity", { signal });
}

export function getDailyCheckIn(
  timeZone: string,
  signal?: AbortSignal,
): Promise<DailyCheckInResponse> {
  const query = new URLSearchParams({ timeZone });
  return apiRequest<DailyCheckInResponse>(`/api/v1/me/check-in?${query}`, { signal });
}

export function createDailyCheckIn(
  timeZone: string,
  signal?: AbortSignal,
): Promise<DailyCheckInResponse> {
  return apiRequest<DailyCheckInResponse>("/api/v1/me/check-in", {
    method: "POST",
    body: JSON.stringify({ timeZone }),
    signal,
  });
}
