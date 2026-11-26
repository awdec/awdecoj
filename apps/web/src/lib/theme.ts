export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "modern-oj-theme";

export function getInitialTheme(storage?: Pick<Storage, "getItem">): Theme {
  try {
    const stored = (storage ?? window.localStorage).getItem(THEME_STORAGE_KEY);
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
  storage?: Pick<Storage, "setItem">,
): void {
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;

  try {
    (storage ?? window.localStorage).setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Persisting the preference is best-effort.
  }
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}
