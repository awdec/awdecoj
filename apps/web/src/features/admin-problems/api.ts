import { ApiRequestError, apiRequest } from "@/lib/api";
import type {
  ActivateTestSetRequest,
  AdminProblemDetail,
  AdminProblemListResponse,
  AdminTagItem,
  AdminTagListResponse,
  AdminTestSet,
  CreateAdminProblemRequest,
  PublishProblemRequest,
  SolutionVerificationResponse,
  UpdateAdminProblemRequest,
  UploadInlineTestCase,
  VerifySolutionRequest,
} from "./types";

export interface ListAdminProblemsParams {
  page?: number;
  pageSize?: number;
  query?: string;
  visibility?: string;
}

export async function listAdminProblems(
  params: ListAdminProblemsParams = {},
  signal?: AbortSignal,
): Promise<AdminProblemListResponse> {
  const search = new URLSearchParams();
  if (params.page && params.page > 1) {
    search.set("page", String(params.page));
  }
  if (params.pageSize) {
    search.set("pageSize", String(params.pageSize));
  }
  const query = params.query?.trim();
  if (query) {
    search.set("q", query);
  }
  if (params.visibility && params.visibility !== "ALL") {
    search.set("visibility", params.visibility);
  }
  const qs = search.toString();
  return apiRequest<AdminProblemListResponse>(
    qs ? `/api/v1/admin/problems?${qs}` : "/api/v1/admin/problems",
    { signal },
  );
}

export async function createAdminProblem(
  payload: CreateAdminProblemRequest,
): Promise<AdminProblemDetail> {
  return apiRequest<AdminProblemDetail>("/api/v1/admin/problems", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getAdminProblem(
  id: number,
  signal?: AbortSignal,
): Promise<AdminProblemDetail> {
  return apiRequest<AdminProblemDetail>(`/api/v1/admin/problems/${id}`, { signal });
}

export async function updateAdminProblem(
  id: number,
  payload: UpdateAdminProblemRequest,
): Promise<AdminProblemDetail> {
  return apiRequest<AdminProblemDetail>(`/api/v1/admin/problems/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function publishAdminProblem(
  id: number,
  payload: PublishProblemRequest = { visibility: "PUBLIC" },
): Promise<AdminProblemDetail> {
  return apiRequest<AdminProblemDetail>(`/api/v1/admin/problems/${id}/publish`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function archiveAdminProblem(id: number): Promise<AdminProblemDetail> {
  return apiRequest<AdminProblemDetail>(`/api/v1/admin/problems/${id}/archive`, {
    method: "POST",
  });
}

export async function uploadAdminProblemTestSetZIP(
  id: number,
  file: File,
  sampleOrdinals: number[] = [],
): Promise<AdminTestSet> {
  const formData = new FormData();
  formData.append("file", file);
  if (sampleOrdinals.length > 0) {
    formData.append("sampleOrdinals", sampleOrdinals.join(","));
  }

  const response = await fetch(`/api/v1/admin/problems/${id}/testsets`, {
    method: "POST",
    body: formData,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    let message = `ZIP 上传失败（HTTP ${response.status}）`;
    let code: string | undefined;
    try {
      const payload = (await response.json()) as { error?: { message?: string; code?: string } };
      if (payload.error?.message) {
        message = payload.error.message;
      }
      code = payload.error?.code;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiRequestError(message, response.status, code);
  }

  return (await response.json()) as AdminTestSet;
}

export async function uploadAdminProblemTestSetCases(
  id: number,
  cases: UploadInlineTestCase[],
): Promise<AdminTestSet> {
  return apiRequest<AdminTestSet>(`/api/v1/admin/problems/${id}/testsets`, {
    method: "POST",
    body: JSON.stringify({ cases }),
  });
}

export async function activateAdminProblemTestSet(
  id: number,
  payload: ActivateTestSetRequest,
): Promise<AdminProblemDetail> {
  return apiRequest<AdminProblemDetail>(`/api/v1/admin/problems/${id}/activate-testset`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyAdminProblemSolution(
  id: number,
  payload: VerifySolutionRequest,
): Promise<SolutionVerificationResponse> {
  return apiRequest<SolutionVerificationResponse>(`/api/v1/admin/problems/${id}/verify-solution`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getAdminProblemVerification(
  id: number,
  verificationId: string,
  signal?: AbortSignal,
): Promise<SolutionVerificationResponse> {
  return apiRequest<SolutionVerificationResponse>(
    `/api/v1/admin/problems/${id}/verifications/${verificationId}`,
    { signal },
  );
}

export async function listAdminTags(signal?: AbortSignal): Promise<AdminTagListResponse> {
  return apiRequest<AdminTagListResponse>("/api/v1/admin/tags", { signal });
}

export async function createAdminTag(name: string): Promise<AdminTagItem> {
  return apiRequest<AdminTagItem>("/api/v1/admin/tags", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}
