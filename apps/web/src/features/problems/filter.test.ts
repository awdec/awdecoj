import { describe, expect, it } from "vitest";

import { filterProblems, paginate } from "./filter";
import { getProblemById, problems } from "./mock-problems";

const allFilters = { query: "", difficulty: "all", tag: "all" } as const;

describe("filterProblems", () => {
  it("returns every problem when filters are empty", () => {
    expect(filterProblems(problems, allFilters)).toHaveLength(8);
  });

  it("matches problem code, title, slug and tags case-insensitively", () => {
    expect(filterProblems(problems, { ...allFilters, query: "p1001" })).toHaveLength(1);
    expect(filterProblems(problems, { ...allFilters, query: "A + B" })).toHaveLength(1);
    expect(filterProblems(problems, { ...allFilters, query: "a-plus-b" })).toHaveLength(1);
    expect(filterProblems(problems, { ...allFilters, query: "前缀和" })).toHaveLength(1);
  });

  it("filters by difficulty and tag together", () => {
    expect(filterProblems(problems, { ...allFilters, difficulty: "hard" })).toHaveLength(2);
    expect(filterProblems(problems, { ...allFilters, tag: "BFS" })).toHaveLength(1);
    expect(
      filterProblems(problems, { ...allFilters, difficulty: "hard", tag: "BFS" }),
    ).toHaveLength(1);
    expect(
      filterProblems(problems, { ...allFilters, difficulty: "easy", tag: "BFS" }),
    ).toHaveLength(0);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterProblems(problems, { ...allFilters, query: "不存在的题目" })).toHaveLength(0);
  });
});

describe("paginate", () => {
  it("splits items into pages", () => {
    const first = paginate(problems, 1, 6);
    expect(first.items).toHaveLength(6);
    expect(first.totalPages).toBe(2);
    expect(first.page).toBe(1);

    const second = paginate(problems, 2, 6);
    expect(second.items).toHaveLength(2);
    expect(second.page).toBe(2);
  });

  it("clamps out-of-range pages", () => {
    expect(paginate(problems, 99, 6).page).toBe(2);
    expect(paginate(problems, 0, 6).page).toBe(1);
    expect(paginate(problems, -3, 6).page).toBe(1);
  });

  it("always exposes at least one page", () => {
    const result = paginate([], 1, 6);
    expect(result.totalPages).toBe(1);
    expect(result.items).toHaveLength(0);
  });
});

describe("mock problem data", () => {
  it("contains the eight seed problems required by D1", () => {
    expect(problems).toHaveLength(8);
    expect(new Set(problems.map((problem) => problem.code)).size).toBe(8);
    expect(new Set(problems.map((problem) => problem.slug)).size).toBe(8);
  });

  it("gives every problem a statement, tags, limits and at least one sample", () => {
    for (const problem of problems) {
      expect(problem.statementMd.length).toBeGreaterThan(80);
      expect(problem.tags.length).toBeGreaterThan(0);
      expect(problem.samples.length).toBeGreaterThan(0);
      expect(problem.timeLimitMs).toBeGreaterThan(0);
      expect(problem.memoryLimitMb).toBeGreaterThan(0);
      expect(problem.starterCode).toContain("int main()");
    }
  });

  it("looks problems up by id", () => {
    expect(getProblemById(1)?.slug).toBe("a-plus-b");
    expect(getProblemById(999)).toBeUndefined();
  });
});
