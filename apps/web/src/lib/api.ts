export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  time: string;
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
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

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/v1/healthz", {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    signal,
  });

  if (!response.ok) {
    const body = await readError(response);
    throw new ApiRequestError(
      body.error?.message ?? `API 请求失败（HTTP ${response.status}）`,
      response.status,
      body.error?.code,
    );
  }

  const payload: unknown = await response.json();
  if (!isHealthResponse(payload)) {
    throw new ApiRequestError("API 返回了无法识别的响应", response.status);
  }

  return payload;
}
