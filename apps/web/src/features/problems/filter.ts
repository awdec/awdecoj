import type { Difficulty, Problem } from "./types";

export interface ProblemFilters {
  query: string;
  difficulty: Difficulty | "all";
  tag: string | "all";
}

export interface PageResult<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
}

export const PAGE_SIZE = 6;

export function filterProblems(items: readonly Problem[], filters: ProblemFilters): Problem[] {
  const query = filters.query.trim().toLocaleLowerCase("zh-CN");

  return items.filter((problem) => {
    if (filters.difficulty !== "all" && problem.difficulty !== filters.difficulty) {
      return false;
    }
    if (filters.tag !== "all" && !problem.tags.includes(filters.tag)) {
      return false;
    }
    if (!query) {
      return true;
    }

    const haystack = [problem.code, problem.slug, problem.title, ...problem.tags]
      .join(" ")
      .toLocaleLowerCase("zh-CN");
    return haystack.includes(query);
  });
}

export function paginate<T>(
  items: readonly T[],
  page: number,
  pageSize = PAGE_SIZE,
): PageResult<T> {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, Math.trunc(page) || 1), totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    totalItems,
  };
}
