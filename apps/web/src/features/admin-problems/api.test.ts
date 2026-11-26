import { afterEach, describe, expect, it, vi } from "vitest";

import {
  activateAdminProblemTestSet,
  archiveAdminProblem,
  createAdminProblem,
  createAdminTag,
  listAdminProblems,
  publishAdminProblem,
  uploadAdminProblemTestSetCases,
  uploadAdminProblemTestSetZIP,
  verifyAdminProblemSolution,
} from "./api";

function mockResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("admin-problems API client", () => {
  it("builds list query and omits ALL visibility", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        mockResponse({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 1 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await listAdminProblems({ page: 2, pageSize: 10, query: "P100", visibility: "ALL" });
    const url = new URL(fetchMock.mock.calls[0]![0] as string, "http://localhost");
    expect(url.pathname).toBe("/api/v1/admin/problems");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("10");
    expect(url.searchParams.get("q")).toBe("P100");
    expect(url.searchParams.has("visibility")).toBe(false);
  });

  it("uploads ZIP using FormData without JSON Content-Type", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(mockResponse({ id: "ts-1", versionNum: 1 }, true, 201));
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([new Uint8Array([80, 75, 5, 6])], "cases.zip", {
      type: "application/zip",
    });
    await uploadAdminProblemTestSetZIP(9, file, [1, 3]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/admin/problems/9/testsets");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get("sampleOrdinals")).toBe("1,3");
    expect(form.get("file")).toBeInstanceOf(File);
  });

  it("propagates API error message on ZIP upload failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        mockResponse({ error: { code: "invalid_testset", message: "unsafe path" } }, false, 400),
      );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([new Uint8Array([1, 2])], "bad.zip");
    await expect(uploadAdminProblemTestSetZIP(9, file)).rejects.toThrow("unsafe path");
  });

  it("sends JSON payloads for create, inline cases, activate, publish, archive, verify and tags", async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ id: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    await createAdminProblem({
      code: "P1009",
      slug: "p1009",
      title: "Test",
      difficulty: "easy",
      tags: ["入门"],
      statementMd: "## Hi",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
    });
    await uploadAdminProblemTestSetCases(1, [{ input: "1\n", output: "1\n", isSample: true }]);
    await activateAdminProblemTestSet(1, { testsetId: "ts-1", sampleOrdinals: [1] });
    await verifyAdminProblemSolution(1, { language: "cpp20", sourceCode: "int main(){}" });
    await publishAdminProblem(1, { visibility: "PUBLIC" });
    await archiveAdminProblem(1);
    await createAdminTag("贪心");

    expect(fetchMock).toHaveBeenCalledTimes(7);
  });
});
