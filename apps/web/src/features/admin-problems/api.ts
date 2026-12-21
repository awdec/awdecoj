import type { components } from "@/lib/api-contract.gen";
import { ApiRequestError, apiRequest } from "@/lib/api";
import type {
  ActivateTestSetRequest,
  AdminProblemDetail,
  AdminProblemListResponse,
  AdminTagItem,
  AdminTagListResponse,
  AdminTestSet,
  CancelSubmissionResponse,
  CheckerConfig,
  CheckerType,
  CreateAdminProblemRequest,
  JudgeAttemptListResponse,
  PublishProblemRequest,
  QueueOverviewResponse,
  RejudgeBatch,
  RejudgeBatchListResponse,
  RejudgeSubmissionResponse,
  SolutionVerificationResponse,
  UpdateAdminProblemRequest,
  UploadInlineTestCase,
  VerifySolutionRequest,
} from "./types";

export interface CheckerOptions {
  checkerType: CheckerType;
  checkerConfig?: CheckerConfig;
}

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
  checker?: CheckerOptions,
): Promise<AdminTestSet> {
  const formData = new FormData();
  formData.append("file", file);
  if (sampleOrdinals.length > 0) {
    formData.append("sampleOrdinals", sampleOrdinals.join(","));
  }
  if (checker) {
    formData.append("checkerType", checker.checkerType);
    if (checker.checkerConfig) {
      formData.append("absEps", String(checker.checkerConfig.absEps));
      formData.append("relEps", String(checker.checkerConfig.relEps));
    }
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
  checker?: CheckerOptions,
): Promise<AdminTestSet> {
  return apiRequest<AdminTestSet>(`/api/v1/admin/problems/${id}/testsets`, {
    method: "POST",
    body: JSON.stringify({
      cases,
      ...(checker
        ? { checkerType: checker.checkerType, checkerConfig: checker.checkerConfig }
        : {}),
    }),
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

export async function rejudgeAdminSubmission(
  submissionId: string,
): Promise<RejudgeSubmissionResponse> {
  return apiRequest<RejudgeSubmissionResponse>(
    `/api/v1/admin/submissions/${encodeURIComponent(submissionId)}/rejudge`,
    { method: "POST" },
  );
}

export async function cancelAdminSubmission(
  submissionId: string,
): Promise<CancelSubmissionResponse> {
  return apiRequest<CancelSubmissionResponse>(
    `/api/v1/admin/submissions/${encodeURIComponent(submissionId)}/cancel`,
    { method: "POST" },
  );
}

export async function listAdminSubmissionAttempts(
  submissionId: string,
  signal?: AbortSignal,
): Promise<JudgeAttemptListResponse> {
  return apiRequest<JudgeAttemptListResponse>(
    `/api/v1/admin/submissions/${encodeURIComponent(submissionId)}/attempts`,
    { signal },
  );
}

export async function rejudgeAdminProblem(problemId: number): Promise<RejudgeBatch> {
  return apiRequest<RejudgeBatch>(`/api/v1/admin/problems/${problemId}/rejudge`, {
    method: "POST",
  });
}

export async function listAdminRejudgeBatches(
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
): Promise<RejudgeBatchListResponse> {
  const search = new URLSearchParams();
  if (page > 1) search.set("page", String(page));
  if (pageSize !== 20) search.set("pageSize", String(pageSize));
  const qs = search.toString();
  return apiRequest<RejudgeBatchListResponse>(
    qs ? `/api/v1/admin/rejudge-batches?${qs}` : "/api/v1/admin/rejudge-batches",
    { signal },
  );
}

export async function getAdminRejudgeBatch(
  batchId: string,
  signal?: AbortSignal,
): Promise<RejudgeBatch> {
  return apiRequest<RejudgeBatch>(`/api/v1/admin/rejudge-batches/${encodeURIComponent(batchId)}`, {
    signal,
  });
}

export async function getAdminQueueOverview(signal?: AbortSignal): Promise<QueueOverviewResponse> {
  return apiRequest<QueueOverviewResponse>("/api/v1/admin/system/queue-overview", { signal });
}

export async function uploadStatementImage(file: File, signal: AbortSignal) {
  return apiRequest<components["schemas"]["StatementImage"]>("/api/v1/admin/statement-images", {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type },
    signal,
  });
}
