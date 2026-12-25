import { describe, expect, it } from "vitest";

import {
  MAX_PROBLEM_QUERY_LENGTH,
  MAX_PROBLEM_TAG_LENGTH,
  MAX_PROBLEM_TAGS,
  parseProblemDifficultyParam,
  parseProblemQueryParam,
  parseProblemTagsParam,
  serializeProblemDifficultyParam,
  serializeProblemQueryParam,
  serializeProblemTagsParam,
  validateProblemsSearch,
} from "./search-params";

describe("problems search params", () => {
  it("parses and serializes query strings including numeric/boolean URL values", () => {
    expect(parseProblemQueryParam("  前缀和  ")).toBe("前缀和");
    expect(parseProblemQueryParam(1001)).toBe("1001");
    expect(parseProblemQueryParam(true)).toBe("true");
    expect(parseProblemQueryParam("   ")).toBeUndefined();
    expect(parseProblemQueryParam(null)).toBeUndefined();
    expect(parseProblemQueryParam(["a"])).toBeUndefined();
    expect(parseProblemQueryParam("a".repeat(MAX_PROBLEM_QUERY_LENGTH))).toBe(
      "a".repeat(MAX_PROBLEM_QUERY_LENGTH),
    );
    expect(parseProblemQueryParam("a".repeat(MAX_PROBLEM_QUERY_LENGTH + 1))).toBeUndefined();
    expect(parseProblemQueryParam("😀".repeat(MAX_PROBLEM_QUERY_LENGTH))).toBe(
      "😀".repeat(MAX_PROBLEM_QUERY_LENGTH),
    );
    expect(parseProblemQueryParam("😀".repeat(MAX_PROBLEM_QUERY_LENGTH + 1))).toBeUndefined();
    expect(serializeProblemQueryParam("  P1001 ")).toBe("P1001");
    expect(serializeProblemQueryParam("")).toBeUndefined();
  });

  it("parses and serializes difficulty filters", () => {
    expect(parseProblemDifficultyParam("easy")).toBe("easy");
    expect(parseProblemDifficultyParam(" HARD ")).toBe("hard");
    expect(parseProblemDifficultyParam("medium")).toBe("medium");
    expect(parseProblemDifficultyParam("all")).toBeUndefined();
    expect(parseProblemDifficultyParam("invalid")).toBeUndefined();
    expect(parseProblemDifficultyParam(123)).toBeUndefined();
    expect(serializeProblemDifficultyParam("all")).toBeUndefined();
    expect(serializeProblemDifficultyParam("hard")).toBe("hard");
  });

  it("parses single, repeated, numeric, and deduplicated tags within API limits", () => {
    expect(parseProblemTagsParam("BFS")).toEqual(["BFS"]);
    expect(parseProblemTagsParam(2025)).toEqual(["2025"]);
    expect(parseProblemTagsParam([" BFS ", 2025, "", "BFS", null, "图论"])).toEqual([
      "BFS",
      "2025",
      "图论",
    ]);
    expect(parseProblemTagsParam(["a".repeat(MAX_PROBLEM_TAG_LENGTH + 1), "DP"])).toEqual(["DP"]);
    expect(parseProblemTagsParam("😀".repeat(MAX_PROBLEM_TAG_LENGTH))).toEqual([
      "😀".repeat(MAX_PROBLEM_TAG_LENGTH),
    ]);
    expect(parseProblemTagsParam("😀".repeat(MAX_PROBLEM_TAG_LENGTH + 1))).toBeUndefined();
    expect(
      parseProblemTagsParam(Array.from({ length: MAX_PROBLEM_TAGS + 5 }, (_, i) => `t${i}`)),
    ).toHaveLength(MAX_PROBLEM_TAGS);
    expect(parseProblemTagsParam([])).toBeUndefined();
    expect(parseProblemTagsParam("   ")).toBeUndefined();
    expect(serializeProblemTagsParam([])).toBeUndefined();
    expect(serializeProblemTagsParam(["数学", "数学", "DP"])).toEqual(["数学", "DP"]);
  });

  it("validates full /problems search objects with explicit undefined keys", () => {
    expect(
      validateProblemsSearch({
        q: "1001",
        difficulty: "easy",
        tag: ["数学", 2025],
        page: "3",
      }),
    ).toEqual({
      q: "1001",
      difficulty: "easy",
      tag: ["数学", "2025"],
      page: 3,
    });

    const cleared = validateProblemsSearch({
      q: "   ",
      difficulty: "unknown",
      tag: "",
      page: "0",
    });
    expect(cleared).toEqual({
      q: undefined,
      difficulty: undefined,
      tag: undefined,
      page: undefined,
    });
    expect(Object.keys(cleared).sort()).toEqual(["difficulty", "page", "q", "tag"]);
  });
});
