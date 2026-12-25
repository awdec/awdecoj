import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_FONT_SIZE,
  DEFAULT_SPLIT_RATIO,
  DEFAULT_WORKSPACE_WIDTH,
  MAX_FONT_SIZE,
  MAX_SPLIT_RATIO,
  MIN_EDITOR_WIDTH,
  MIN_FONT_SIZE,
  MIN_SPLIT_RATIO,
  WORKSPACE_HANDLES_TOTAL,
  WORKSPACE_LAYOUT_STORAGE_KEY,
  applyRightEdgeResize,
  clampFontSize,
  clampSplitRatio,
  computeDefaultWorkspaceWidth,
  computeEffectiveWorkspaceLayout,
  loadDraftPersistenceEnabled,
  loadFontSize,
  loadPreferredJudgeMode,
  loadPreferredLanguage,
  loadSplitRatio,
  loadWorkspaceRightResize,
  parseLanguageParam,
  saveDraftPersistenceEnabled,
  saveFontSize,
  savePreferredJudgeMode,
  savePreferredLanguage,
  saveSplitRatio,
  saveWorkspaceRightResize,
} from "./preferences";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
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

describe("workspace default width and right resize preferences", () => {
  it("uses a uniform 72% desktop ratio with the original 1104px floor", () => {
    expect(computeDefaultWorkspaceWidth(1024, 976)).toBe(976);
    expect(computeDefaultWorkspaceWidth(1280, 1232)).toBe(DEFAULT_WORKSPACE_WIDTH);
    expect(computeDefaultWorkspaceWidth(1440, 1392)).toBe(DEFAULT_WORKSPACE_WIDTH);
    expect(computeDefaultWorkspaceWidth(1536, 1488)).toBe(Math.round(1536 * 0.72));
    expect(computeDefaultWorkspaceWidth(1920, 1872)).toBe(Math.round(1920 * 0.72));
    expect(computeDefaultWorkspaceWidth(2560, 2512)).toBe(Math.round(2560 * 0.72));
    expect(computeDefaultWorkspaceWidth(Number.NaN, 1200)).toBe(DEFAULT_WORKSPACE_WIDTH);
  });

  it("keeps statement anchored and stops at the right boundary without consuming left margin", () => {
    const start = { statementWidth: 800, editorWidth: 800, leftOffset: 90 };
    const grown = applyRightEdgeResize(start, 860, 1872);
    expect(grown).toEqual({ statementWidth: 800, editorWidth: 860, leftOffset: 90 });

    const maxEdge = applyRightEdgeResize(start, 1200, 1872);
    expect(maxEdge.statementWidth).toBe(800);
    expect(maxEdge.editorWidth).toBe(1872 - WORKSPACE_HANDLES_TOTAL - 800 - 90);
    expect(maxEdge.leftOffset).toBe(90);

    const shrunk = applyRightEdgeResize(start, 100, 1872);
    expect(shrunk.editorWidth).toBe(MIN_EDITOR_WIDTH);
    expect(shrunk.leftOffset).toBe(90);
  });

  it("shrinks saved wide layouts proportionally when viewport narrows", () => {
    const saved = { statementWidth: 900, editorWidth: 1100, leftOffset: 100 };
    const wide = computeEffectiveWorkspaceLayout(saved, 2400);
    expect(wide.statementWidth).toBe(900);
    expect(wide.editorWidth).toBe(1100);
    expect(wide.leftOffset).toBe(100);

    const narrow = computeEffectiveWorkspaceLayout(saved, 1200);
    expect(narrow.totalWidth).toBe(1200);
    expect(narrow.leftOffset).toBe(0);
    expect(narrow.statementWidth + narrow.editorWidth + WORKSPACE_HANDLES_TOTAL).toBe(1200);
    expect(narrow.editorWidth).toBeGreaterThan(narrow.statementWidth);
  });

  it("persists, validates and clears workspace right resize preferences", () => {
    const storage = memoryStorage();
    expect(loadWorkspaceRightResize(storage)).toBeNull();

    saveWorkspaceRightResize(
      { statementWidth: 780.4, editorWidth: 920.6, leftOffset: 44.2 },
      storage,
    );
    expect(loadWorkspaceRightResize(storage)).toEqual({
      statementWidth: 780,
      editorWidth: 921,
      leftOffset: 44,
    });

    saveWorkspaceRightResize(null, storage);
    expect(storage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY)).toBeNull();
    expect(loadWorkspaceRightResize(storage)).toBeNull();

    expect(
      loadWorkspaceRightResize(memoryStorage({ [WORKSPACE_LAYOUT_STORAGE_KEY]: "not-json" })),
    ).toBeNull();
    expect(
      loadWorkspaceRightResize(
        memoryStorage({
          [WORKSPACE_LAYOUT_STORAGE_KEY]: JSON.stringify({
            statementWidth: 50,
            editorWidth: 800,
            leftOffset: 0,
          }),
        }),
      ),
    ).toBeNull();
    expect(
      loadWorkspaceRightResize(
        memoryStorage({
          [WORKSPACE_LAYOUT_STORAGE_KEY]: JSON.stringify({
            statementWidth: 800,
            editorWidth: 800,
            leftOffset: -10,
          }),
        }),
      ),
    ).toBeNull();
  });
});
