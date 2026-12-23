import { afterEach, describe, expect, it, vi } from "vitest";

import { getProblem, listProblems, loadLegacyTagCounts } from "./api";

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
      solvedCount: 0,
      tags: [],
      appliedTags: ["BFS", "图论"],
      difficultyCounts: { easy: 0, medium: 0, hard: 0 },
    };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      listProblems({
        query: "前缀和",
        difficulty: "hard",
        tags: ["BFS", "图论"],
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
    expect(url.searchParams.getAll("tag")).toEqual(["BFS", "图论"]);
  });

  it("filters the entire legacy result before paginating multiple tags", async () => {
    const items = Array.from({ length: 8 }, (_, i) => ({
      tags: i === 7 ? ["图论", "BFS"] : ["图论"],
      userStatus: i === 7 ? "SOLVED" : "UNTRIED",
    }));
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(mockResponse({ items: items.slice(0, 6), total: 8 }))
        .mockResolvedValueOnce(mockResponse({ items, total: 8 })),
    );
    const result = await listProblems({
      query: "",
      difficulty: "all",
      tags: ["图论", "BFS"],
      page: 1,
      pageSize: 6,
    });
    expect(result).toMatchObject({ items: [items[7]], total: 1, totalPages: 1, solvedCount: 1 });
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

    await listProblems({ query: "  ", difficulty: "all", tags: [], page: 1, pageSize: 6 });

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

describe("legacy tag counts", () => {
  it("counts tags across the whole public list, once per problem", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        total: 8,
        items: Array.from({ length: 8 }, (_, i) => ({
          tags: i === 7 ? ["数学", "BFS", "数学"] : ["数学"],
        })),
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadLegacyTagCounts()).resolves.toEqual({ 数学: 8, BFS: 1 });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/problems?page=1&pageSize=50");
  });

  it("never treats a partial page as global counts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mockResponse({ total: 51, items: [{ tags: ["数学"] }] })),
    );
    await expect(loadLegacyTagCounts()).resolves.toBeNull();
  });
});
