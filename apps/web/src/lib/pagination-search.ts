export const MAX_PAGE_PARAM = 1_000_000;

/** Parses a `?page=` search param into a positive integer in [1, MAX_PAGE_PARAM] (defaults to 1). */
export function parsePageParam(value: unknown): number {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_PAGE_PARAM
  ) {
    return value;
  }
  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= MAX_PAGE_PARAM) {
      return parsed;
    }
  }
  return 1;
}

/** Normalizes a page number for URL search params (omits page 1 to keep default URLs clean). */
export function serializePageParam(page: number): number | undefined {
  return Number.isInteger(page) && page > 1 ? page : undefined;
}
