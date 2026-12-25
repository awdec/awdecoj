import type { JudgeMode, Language } from "@/features/submissions/types";

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 20;
export const DEFAULT_FONT_SIZE = 14;

export const MIN_SPLIT_RATIO = 32;
export const MAX_SPLIT_RATIO = 68;
export const DEFAULT_SPLIT_RATIO = 50;

export const WORKSPACE_HANDLE_WIDTH = 12;
// Only the middle splitter occupies a grid column; the right drag handle hangs inside <main>'s right padding.
export const WORKSPACE_HANDLES_TOTAL = WORKSPACE_HANDLE_WIDTH;
export const DEFAULT_WORKSPACE_WIDTH = 1104; // max-w-6xl (1152px) minus sm:px-6 (48px)
// Match the 1104 / 1536 ≈ 72% desktop ratio across wider monitors (14% margin on each side).
export const DEFAULT_WORKSPACE_VIEWPORT_RATIO = 0.72;
export const MIN_STATEMENT_WIDTH = 320;
export const MIN_EDITOR_WIDTH = 420;
export const WORKSPACE_LAYOUT_STORAGE_KEY = "modern-oj:workspace-layout";

export interface WorkspaceRightResize {
  statementWidth: number;
  editorWidth: number;
  leftOffset: number;
}

export interface EffectiveWorkspaceLayout {
  statementWidth: number;
  editorWidth: number;
  totalWidth: number;
  leftOffset: number;
  splitRatio: number;
}

export function computeDefaultWorkspaceWidth(
  viewportWidth: number,
  availableWidth: number,
): number {
  const safeAvailable = Math.max(0, availableWidth);
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return Math.min(safeAvailable, DEFAULT_WORKSPACE_WIDTH);
  }
  const target = Math.max(
    DEFAULT_WORKSPACE_WIDTH,
    Math.round(viewportWidth * DEFAULT_WORKSPACE_VIEWPORT_RATIO),
  );
  return Math.min(safeAvailable, target);
}

export function computeEffectiveWorkspaceLayout(
  resize: WorkspaceRightResize,
  availableWidth: number,
): EffectiveWorkspaceLayout {
  const safeAvailable = Math.max(0, availableWidth);
  const contentAvailable = Math.max(0, safeAvailable - WORKSPACE_HANDLES_TOTAL);
  const savedTotal = resize.statementWidth + resize.editorWidth;

  if (savedTotal <= 0 || contentAvailable <= 0) {
    const half = Math.max(0, contentAvailable / 2);
    return {
      statementWidth: half,
      editorWidth: half,
      totalWidth: contentAvailable + WORKSPACE_HANDLES_TOTAL,
      leftOffset: 0,
      splitRatio: DEFAULT_SPLIT_RATIO,
    };
  }

  if (savedTotal <= contentAvailable) {
    const totalWidth = savedTotal + WORKSPACE_HANDLES_TOTAL;
    return {
      statementWidth: resize.statementWidth,
      editorWidth: resize.editorWidth,
      totalWidth,
      leftOffset: Math.max(0, Math.min(resize.leftOffset, safeAvailable - totalWidth)),
      splitRatio: clampSplitRatio((resize.statementWidth / savedTotal) * 100),
    };
  }

  // Shrink proportionally when the viewport is narrower than the saved layout so nothing overflows.
  const minStatement = Math.min(MIN_STATEMENT_WIDTH, contentAvailable / 2);
  const minEditor = Math.min(MIN_EDITOR_WIDTH, contentAvailable / 2);
  const rawStatement = (resize.statementWidth / savedTotal) * contentAvailable;
  const statementWidth = Math.max(
    minStatement,
    Math.min(contentAvailable - minEditor, rawStatement),
  );
  const editorWidth = Math.max(0, contentAvailable - statementWidth);
  return {
    statementWidth,
    editorWidth,
    totalWidth: safeAvailable,
    leftOffset: 0,
    splitRatio: clampSplitRatio((statementWidth / contentAvailable) * 100),
  };
}

export function applyRightEdgeResize(
  start: WorkspaceRightResize,
  nextEditorWidth: number,
  availableWidth: number,
): WorkspaceRightResize {
  const safeAvailable = Math.max(0, availableWidth);
  const contentAvailable = Math.max(0, safeAvailable - WORKSPACE_HANDLES_TOTAL);
  const minStatement = Math.min(MIN_STATEMENT_WIDTH, contentAvailable / 2);
  const minEditor = Math.min(MIN_EDITOR_WIDTH, contentAvailable / 2);
  const leftOffset = Math.round(Math.max(0, Math.min(start.leftOffset, safeAvailable)));
  // Stop at the right boundary instead of consuming the left margin, so the statement card never shifts.
  const maxContentFromLeft = Math.max(0, contentAvailable - leftOffset);
  const statementWidth = Math.round(
    Math.min(
      Math.max(start.statementWidth, minStatement),
      Math.max(minStatement, maxContentFromLeft - minEditor),
    ),
  );
  const maxEditor = Math.max(minEditor, maxContentFromLeft - statementWidth);
  const editorWidth = Math.round(Math.min(Math.max(nextEditorWidth, minEditor), maxEditor));
  return { statementWidth, editorWidth, leftOffset };
}

function isValidLayoutDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 200 && value <= 10_000;
}

export function loadWorkspaceRightResize(
  storage?: Pick<Storage, "getItem">,
  key = WORKSPACE_LAYOUT_STORAGE_KEY,
): WorkspaceRightResize | null {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (
      !isValidLayoutDimension(record.statementWidth) ||
      !isValidLayoutDimension(record.editorWidth) ||
      typeof record.leftOffset !== "number" ||
      !Number.isFinite(record.leftOffset) ||
      record.leftOffset < 0 ||
      record.leftOffset > 10_000
    ) {
      return null;
    }
    return {
      statementWidth: Math.round(record.statementWidth),
      editorWidth: Math.round(record.editorWidth),
      leftOffset: Math.round(record.leftOffset),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceRightResize(
  value: WorkspaceRightResize | null,
  storage?: Pick<Storage, "setItem" | "removeItem">,
  key = WORKSPACE_LAYOUT_STORAGE_KEY,
): void {
  try {
    const target = storage ?? window.localStorage;
    if (value === null) {
      target.removeItem(key);
      return;
    }
    target.setItem(
      key,
      JSON.stringify({
        statementWidth: Math.round(value.statementWidth),
        editorWidth: Math.round(value.editorWidth),
        leftOffset: Math.round(value.leftOffset),
      }),
    );
  } catch {
    // Best-effort persistence.
  }
}

export function clampFontSize(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_FONT_SIZE;
  }
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(value)));
}

export function loadFontSize(
  storage?: Pick<Storage, "getItem">,
  key = "modern-oj:editor-font-size",
): number {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    if (!raw) {
      return DEFAULT_FONT_SIZE;
    }
    return clampFontSize(Number(raw));
  } catch {
    return DEFAULT_FONT_SIZE;
  }
}

export function saveFontSize(
  value: number,
  storage?: Pick<Storage, "setItem">,
  key = "modern-oj:editor-font-size",
): void {
  try {
    (storage ?? window.localStorage).setItem(key, String(clampFontSize(value)));
  } catch {
    // Persisting the preference is best-effort.
  }
}

export function parseLanguageParam(value: unknown): Language | null {
  return value === "cpp20" || value === "python3" ? value : null;
}

export function loadPreferredLanguage(
  storage?: Pick<Storage, "getItem">,
  key = "modern-oj:editor-language",
): Language {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    if (raw === "python3" || raw === "cpp20") {
      return raw;
    }
    return "cpp20";
  } catch {
    return "cpp20";
  }
}

export function savePreferredLanguage(
  language: Language,
  storage?: Pick<Storage, "setItem">,
  key = "modern-oj:editor-language",
): void {
  try {
    (storage ?? window.localStorage).setItem(key, language);
  } catch {
    // Best-effort persistence.
  }
}

export const JUDGE_MODE_STORAGE_KEY = "modern-oj:editor-judge-mode";

export function loadPreferredJudgeMode(
  storage?: Pick<Storage, "getItem">,
  key = JUDGE_MODE_STORAGE_KEY,
): JudgeMode {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    return raw === "ioi" ? "ioi" : "icpc";
  } catch {
    return "icpc";
  }
}

export function savePreferredJudgeMode(
  mode: JudgeMode,
  storage?: Pick<Storage, "setItem">,
  key = JUDGE_MODE_STORAGE_KEY,
): void {
  try {
    (storage ?? window.localStorage).setItem(key, mode);
  } catch {
    // Best-effort persistence.
  }
}

export function clampSplitRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SPLIT_RATIO;
  }
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Math.round(value * 10) / 10));
}

export function loadSplitRatio(
  storage?: Pick<Storage, "getItem">,
  key = "modern-oj:workspace-split",
): number {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    if (!raw) {
      return DEFAULT_SPLIT_RATIO;
    }
    return clampSplitRatio(Number(raw));
  } catch {
    return DEFAULT_SPLIT_RATIO;
  }
}

export function saveSplitRatio(
  ratio: number,
  storage?: Pick<Storage, "setItem">,
  key = "modern-oj:workspace-split",
): void {
  try {
    (storage ?? window.localStorage).setItem(key, String(clampSplitRatio(ratio)));
  } catch {
    // Best-effort persistence.
  }
}

export function loadDraftPersistenceEnabled(
  storage?: Pick<Storage, "getItem">,
  key = "modern-oj:draft-enabled",
): boolean {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    if (raw === "false") {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export function saveDraftPersistenceEnabled(
  enabled: boolean,
  storage?: Pick<Storage, "setItem">,
  key = "modern-oj:draft-enabled",
): void {
  try {
    (storage ?? window.localStorage).setItem(key, enabled ? "true" : "false");
  } catch {
    // Best-effort persistence.
  }
}
