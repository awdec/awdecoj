import { describe, expect, it } from "vitest";

import { MAX_PAGE_PARAM, parsePageParam, serializePageParam } from "./pagination-search";

describe("pagination search params", () => {
  it("parses valid positive integer page values", () => {
    expect(parsePageParam(1)).toBe(1);
    expect(parsePageParam(3)).toBe(3);
    expect(parsePageParam("2")).toBe(2);
    expect(parsePageParam("15")).toBe(15);
    expect(parsePageParam(MAX_PAGE_PARAM)).toBe(MAX_PAGE_PARAM);
    expect(parsePageParam(String(MAX_PAGE_PARAM))).toBe(MAX_PAGE_PARAM);
  });

  it("falls back to page 1 for missing, invalid, or out-of-range values", () => {
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam(null)).toBe(1);
    expect(parsePageParam(0)).toBe(1);
    expect(parsePageParam(-2)).toBe(1);
    expect(parsePageParam(1.5)).toBe(1);
    expect(parsePageParam(Number.NaN)).toBe(1);
    expect(parsePageParam(Number.POSITIVE_INFINITY)).toBe(1);
    expect(parsePageParam(MAX_PAGE_PARAM + 1)).toBe(1);
    expect(parsePageParam("0")).toBe(1);
    expect(parsePageParam("02")).toBe(1);
    expect(parsePageParam("-1")).toBe(1);
    expect(parsePageParam("2abc")).toBe(1);
    expect(parsePageParam(String(MAX_PAGE_PARAM + 1))).toBe(1);
    expect(parsePageParam("99999999999999999999")).toBe(1);
    expect(parsePageParam(["2"])).toBe(1);
  });

  it("omits page 1 when serializing to URL search params", () => {
    expect(serializePageParam(1)).toBeUndefined();
    expect(serializePageParam(0)).toBeUndefined();
    expect(serializePageParam(-1)).toBeUndefined();
    expect(serializePageParam(2)).toBe(2);
    expect(serializePageParam(10)).toBe(10);
  });
});
