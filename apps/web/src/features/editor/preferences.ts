export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 20;
export const DEFAULT_FONT_SIZE = 14;

export function clampFontSize(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_FONT_SIZE;
  }
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(value)));
}

export function loadFontSize(
  storage: Pick<Storage, "getItem"> = window.localStorage,
  key = "modern-oj:editor-font-size",
): number {
  try {
    const raw = storage.getItem(key);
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
  storage: Pick<Storage, "setItem"> = window.localStorage,
  key = "modern-oj:editor-font-size",
): void {
  try {
    storage.setItem(key, String(clampFontSize(value)));
  } catch {
    // Persisting the preference is best-effort.
  }
}
