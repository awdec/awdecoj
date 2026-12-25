import { parsePageParam, serializePageParam } from "@/lib/pagination-search";
import type { Difficulty } from "./types";

export const MAX_PROBLEM_QUERY_LENGTH = 200;
export const MAX_PROBLEM_TAG_LENGTH = 100;
export const MAX_PROBLEM_TAGS = 100;

export interface ProblemsSearch {
  q?: string;
  difficulty?: Difficulty;
  tag?: string[];
  page?: number;
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function normalizeScalarString(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "boolean") {
    return String(value);
  }
  return undefined;
}

/** Parses a `?q=` search param into a trimmed non-empty string within API length limits. */
export function parseProblemQueryParam(value: unknown): string | undefined {
  const normalized = normalizeScalarString(value);
  if (!normalized || codePointLength(normalized) > MAX_PROBLEM_QUERY_LENGTH) {
    return undefined;
  }
  return normalized;
}

/** Serializes a search input string for URL search params (omits empty or overlong values). */
export function serializeProblemQueryParam(value: string): string | undefined {
  return parseProblemQueryParam(value);
}

/** Parses a `?difficulty=` search param into a supported difficulty (defaults to omitted/"all"). */
export function parseProblemDifficultyParam(value: unknown): Difficulty | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "easy" || normalized === "medium" || normalized === "hard") {
    return normalized;
  }
  return undefined;
}

/** Serializes a difficulty filter for URL search params (omits "all"). */
export function serializeProblemDifficultyParam(value: Difficulty | "all"): Difficulty | undefined {
  return value === "all" ? undefined : value;
}

/** Parses `?tag=` search params (single value or array) into deduplicated tags within API limits. */
export function parseProblemTagsParam(value: unknown): string[] | undefined {
  const rawItems = Array.isArray(value) ? value : [value];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of rawItems) {
    if (tags.length >= MAX_PROBLEM_TAGS) {
      break;
    }
    if (typeof item !== "string" && !(typeof item === "number" && Number.isFinite(item))) {
      continue;
    }
    const normalized = String(item).trim();
    if (
      !normalized ||
      codePointLength(normalized) > MAX_PROBLEM_TAG_LENGTH ||
      seen.has(normalized)
    ) {
      continue;
    }
    seen.add(normalized);
    tags.push(normalized);
  }
  return tags.length > 0 ? tags : undefined;
}

/** Serializes selected tags for URL search params (omits empty selection and normalizes duplicates). */
export function serializeProblemTagsParam(tags: string[]): string[] | undefined {
  return parseProblemTagsParam(tags);
}

/** Validates all `/problems` URL search params; returns explicit `undefined` keys to clear invalid values. */
export function validateProblemsSearch(search: Record<string, unknown>): ProblemsSearch {
  return {
    q: parseProblemQueryParam(search.q),
    difficulty: parseProblemDifficultyParam(search.difficulty),
    tag: parseProblemTagsParam(search.tag),
    page: serializePageParam(parsePageParam(search.page)),
  };
}
