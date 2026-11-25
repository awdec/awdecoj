export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "modern-oj-theme";

export function getInitialTheme(storage: Pick<Storage, "getItem"> = window.localStorage): Theme {
  try {
    const stored = storage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    // localStorage may be unavailable in private or restricted contexts.
  }
  return "dark";
}

export function applyTheme(
  theme: Theme,
  root: HTMLElement = document.documentElement,
  storage: Pick<Storage, "setItem"> = window.localStorage,
): void {
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;

  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Persisting the preference is best-effort.
  }
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}
