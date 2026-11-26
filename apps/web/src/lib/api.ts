import type { components } from "./api-contract.gen";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type ApiErrorEnvelope = components["schemas"]["ErrorEnvelope"];

interface ErrorEnvelope {
  error?: Partial<components["schemas"]["ApiError"]>;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

function isHealthResponse(value: unknown): value is HealthResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.status === "string" &&
    typeof candidate.service === "string" &&
    typeof candidate.version === "string" &&
    typeof candidate.time === "string"
  );
}

async function readError(response: Response): Promise<ErrorEnvelope> {
  try {
    return (await response.json()) as ErrorEnvelope;
  } catch {
    return {};
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    method: init.method ?? "GET",
    headers,
    credentials: "same-origin",
  });

  if (!response.ok) {
    const body = await readError(response);
    throw new ApiRequestError(
      body.error?.message ?? `API 请求失败（HTTP ${response.status}）`,
      response.status,
      body.error?.code,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const payload: unknown = await apiRequest("/api/v1/healthz", { signal });
  if (!isHealthResponse(payload)) {
    throw new ApiRequestError("API 返回了无法识别的响应", 200);
  }
  return payload;
}
