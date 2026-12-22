// 标签分类规则（纯前端，不依赖后端）：
// - 年份：四位数字标签（如 2025）
// - 来源：SOURCE_TAGS 列表中的标签（如 ECNU）；新增来源只需在此登记
// - 算法：其余标签兜底
export type TagCategory = "source" | "year" | "algorithm";

export const TAG_CATEGORY_LABELS: Record<TagCategory, string> = {
  source: "来源",
  year: "年份",
  algorithm: "算法",
};

const SOURCE_TAGS: ReadonlySet<string> = new Set(["ECNU"]);

const YEAR_TAG_PATTERN = /^\d{4}$/;

export function classifyTag(tag: string): TagCategory {
  if (YEAR_TAG_PATTERN.test(tag)) return "year";
  if (SOURCE_TAGS.has(tag)) return "source";
  return "algorithm";
}
