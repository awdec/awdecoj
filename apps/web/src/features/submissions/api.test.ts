import { afterEach, describe, expect, it, vi } from "vitest";

import { createSubmission, getSubmission, listSubmissions } from "./api";

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: true,
    status,
    json: async () => body,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("submission API client", () => {
  it("posts the source code with JSON content type", async () => {
    const payload = { submissionId: "abc", status: "PENDING" };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(payload, 202));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createSubmission({ problemId: 1, sourceCode: "int main(){}" })).resolves.toEqual(
      payload,
    );

    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("/api/v1/submissions");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({
      problemId: 1,
      language: "cpp20",
      sourceCode: "int main(){}",
    });
    expect(init.credentials).toBe("same-origin");
  });

  it("encodes the submission id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ id: "x" }));
    vi.stubGlobal("fetch", fetchMock);

    await getSubmission("a b/c");

    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/submissions/a%20b%2Fc");
  });

  it("trims and encodes the submission username filter", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        mockResponse({ items: [], page: 1, pageSize: 10, total: 0, totalPages: 1 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await listSubmissions({
      page: 1,
      pageSize: 10,
      problemSlug: " a-plus-b ",
      problemQuery: " P1001 ",
      username: " AdMin ",
      scope: "all",
    });

    const [url] = fetchMock.mock.calls[0]! as [string, RequestInit];
    const parsed = new URL(url, "http://oj.local");
    expect(parsed.searchParams.get("problemSlug")).toBe("a-plus-b");
    expect(parsed.searchParams.get("problemQuery")).toBe("P1001");
    expect(parsed.searchParams.get("username")).toBe("AdMin");
    expect(parsed.searchParams.get("scope")).toBe("all");
  });
});
