import type { JudgeMode, Language } from "@/features/submissions/types";

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 20;
export const DEFAULT_FONT_SIZE = 14;

export const MIN_SPLIT_RATIO = 32;
export const MAX_SPLIT_RATIO = 68;
export const DEFAULT_SPLIT_RATIO = 50;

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
