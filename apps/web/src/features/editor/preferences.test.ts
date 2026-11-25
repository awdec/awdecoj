import { describe, expect, it } from "vitest";

import {
  DEFAULT_FONT_SIZE,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  clampFontSize,
  loadFontSize,
  saveFontSize,
} from "./preferences";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("editor font preferences", () => {
  it("clamps values into the supported range", () => {
    expect(clampFontSize(10)).toBe(MIN_FONT_SIZE);
    expect(clampFontSize(14.4)).toBe(14);
    expect(clampFontSize(99)).toBe(MAX_FONT_SIZE);
    expect(clampFontSize(Number.NaN)).toBe(DEFAULT_FONT_SIZE);
  });

  it("defaults when nothing is stored", () => {
    expect(loadFontSize(memoryStorage())).toBe(DEFAULT_FONT_SIZE);
  });

  it("loads and clamps a stored value", () => {
    expect(loadFontSize(memoryStorage({ "modern-oj:editor-font-size": "18" }))).toBe(18);
    expect(loadFontSize(memoryStorage({ "modern-oj:editor-font-size": "100" }))).toBe(
      MAX_FONT_SIZE,
    );
    expect(loadFontSize(memoryStorage({ "modern-oj:editor-font-size": "abc" }))).toBe(
      DEFAULT_FONT_SIZE,
    );
  });

  it("saves a clamped value", () => {
    const storage = memoryStorage();
    saveFontSize(30, storage);
    expect(loadFontSize(storage)).toBe(MAX_FONT_SIZE);
  });
});
