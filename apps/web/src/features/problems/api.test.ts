import { afterEach, describe, expect, it, vi } from "vitest";

import { getProblem, listProblems } from "./api";

function mockResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("problem API client", () => {
  it("builds the list query from filters and pagination", async () => {
    const payload = {
      items: [],
      page: 2,
      pageSize: 6,
      total: 0,
      totalPages: 1,
      tags: [],
      difficultyCounts: { easy: 0, medium: 0, hard: 0 },
    };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      listProblems({
        query: "前缀和",
        difficulty: "hard",
        tag: "BFS",
        page: 2,
        pageSize: 6,
      }),
    ).resolves.toEqual(payload);

    const call = fetchMock.mock.calls[0]!;
    const url = new URL(call[0] as string, "http://localhost");
    expect(url.pathname).toBe("/api/v1/problems");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("6");
    expect(url.searchParams.get("q")).toBe("前缀和");
    expect(url.searchParams.get("difficulty")).toBe("hard");
    expect(url.searchParams.get("tag")).toBe("BFS");
  });

  it("omits empty filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        items: [],
        page: 1,
        pageSize: 6,
        total: 0,
        totalPages: 1,
        tags: [],
        difficultyCounts: { easy: 0, medium: 0, hard: 0 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listProblems({ query: "  ", difficulty: "all", tag: "all", page: 1, pageSize: 6 });

    const url = new URL(fetchMock.mock.calls[0]![0] as string, "http://localhost");
    expect(url.searchParams.has("q")).toBe(false);
    expect(url.searchParams.has("difficulty")).toBe(false);
    expect(url.searchParams.has("tag")).toBe(false);
  });

  it("encodes the slug in the detail path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ id: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    await getProblem("a b/c");

    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/problems/a%20b%2Fc");
  });
});
