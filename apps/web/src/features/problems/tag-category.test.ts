import { expect, it } from "vitest";
import { classifyTag, TAG_CATEGORY_LABELS } from "./tag-category";

it("classifies four-digit tags as year", () => {
  expect(classifyTag("2020")).toBe("year");
  expect(classifyTag("2025")).toBe("year");
  expect(classifyTag("2026")).toBe("year");
  expect(classifyTag("9999")).toBe("year");
});

it("classifies listed source tags as source", () => {
  expect(classifyTag("ECNU")).toBe("source");
});

it("falls back to algorithm for everything else", () => {
  expect(classifyTag("动态规划")).toBe("algorithm");
  expect(classifyTag("BFS")).toBe("algorithm");
  expect(classifyTag("入门")).toBe("algorithm");
  // 边界：不足或超出四位、含空格、大小写不匹配的来源名都不算年份/来源
  expect(classifyTag("202")).toBe("algorithm");
  expect(classifyTag("20255")).toBe("algorithm");
  expect(classifyTag(" 2025")).toBe("algorithm");
  expect(classifyTag("ecnu")).toBe("algorithm");
  expect(classifyTag("")).toBe("algorithm");
});

it("labels every category in Chinese", () => {
  expect(TAG_CATEGORY_LABELS).toEqual({
    source: "来源",
    year: "年份",
    algorithm: "算法",
  });
});
