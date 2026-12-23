import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_FONT_SIZE,
  DEFAULT_SPLIT_RATIO,
  MAX_FONT_SIZE,
  MAX_SPLIT_RATIO,
  MIN_FONT_SIZE,
  MIN_SPLIT_RATIO,
  clampFontSize,
  clampSplitRatio,
  loadDraftPersistenceEnabled,
  loadFontSize,
  loadPreferredJudgeMode,
  loadPreferredLanguage,
  loadSplitRatio,
  parseLanguageParam,
  saveDraftPersistenceEnabled,
  saveFontSize,
  savePreferredJudgeMode,
  savePreferredLanguage,
  saveSplitRatio,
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

  it("handles a throwing localStorage getter", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });

    expect(loadFontSize()).toBe(DEFAULT_FONT_SIZE);
    expect(() => saveFontSize(16)).not.toThrow();
  });

  it("saves a clamped value", () => {
    const storage = memoryStorage();
    saveFontSize(30, storage);
    expect(loadFontSize(storage)).toBe(MAX_FONT_SIZE);
  });

  it("persists language, split ratio and draft toggle preferences", () => {
    const storage = memoryStorage();
    expect(loadPreferredLanguage(storage)).toBe("cpp20");
    savePreferredLanguage("python3", storage);
    expect(loadPreferredLanguage(storage)).toBe("python3");

    expect(loadSplitRatio(storage)).toBe(DEFAULT_SPLIT_RATIO);
    expect(clampSplitRatio(10)).toBe(MIN_SPLIT_RATIO);
    expect(clampSplitRatio(90)).toBe(MAX_SPLIT_RATIO);
    saveSplitRatio(58.4, storage);
    expect(loadSplitRatio(storage)).toBe(58.4);

    expect(loadDraftPersistenceEnabled(storage)).toBe(true);
    saveDraftPersistenceEnabled(false, storage);
    expect(loadDraftPersistenceEnabled(storage)).toBe(false);

    expect(loadPreferredJudgeMode(storage)).toBe("icpc");
    savePreferredJudgeMode("ioi", storage);
    expect(loadPreferredJudgeMode(storage)).toBe("ioi");
    expect(loadPreferredJudgeMode(memoryStorage({ "modern-oj:editor-judge-mode": "bad" }))).toBe(
      "icpc",
    );
  });
});

describe("parseLanguageParam", () => {
  it("accepts only supported editor languages", () => {
    expect(parseLanguageParam("cpp20")).toBe("cpp20");
    expect(parseLanguageParam("python3")).toBe("python3");
    expect(parseLanguageParam("java")).toBeNull();
    expect(parseLanguageParam("")).toBeNull();
    expect(parseLanguageParam(undefined)).toBeNull();
    expect(parseLanguageParam(null)).toBeNull();
    expect(parseLanguageParam(["cpp20"])).toBeNull();
    expect(parseLanguageParam(123)).toBeNull();
  });
});
