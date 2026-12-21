import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError, getHealth } from "@/lib/api";

function mockResponse(body: unknown, init: { ok?: boolean; status?: number } = {}): Response {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => body,
  } as Response;
}

describe("getHealth", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a valid health payload", async () => {
    const payload = {
      status: "ok",
      service: "modern-oj-api",
      version: "0.1.0-d0",
      time: "2026-11-25T00:00:00Z",
    };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getHealth()).resolves.toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/healthz",
      expect.objectContaining({ method: "GET", credentials: "same-origin" }),
    );
  });

  it("throws a typed error when the API responds with an error envelope", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          mockResponse(
            { error: { code: "not_found", message: "resource not found" } },
            { ok: false, status: 404 },
          ),
        ),
    );

    await expect(getHealth()).rejects.toMatchObject({
      name: "ApiRequestError",
      status: 404,
      code: "not_found",
      message: "resource not found",
    });
    await expect(getHealth()).rejects.toBeInstanceOf(ApiRequestError);
  });

  it("shows a retry hint when the service provides no error message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse({}, { ok: false, status: 503 })));
    await expect(getHealth()).rejects.toMatchObject({
      status: 503,
      message: "请求失败，请稍后重试。",
    });
  });

  it("rejects malformed payloads instead of trusting the server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse({ status: "ok" })));

    await expect(getHealth()).rejects.toThrow("无法识别的响应");
  });
});
