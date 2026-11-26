import { describe, expect, it, vi } from "vitest";

import { THEME_STORAGE_KEY, applyTheme, getInitialTheme, nextTheme } from "@/lib/theme";

function createStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("theme", () => {
  it("defaults to dark when nothing is stored", () => {
    expect(getInitialTheme(createStorage())).toBe("dark");
  });

  it("reads a stored valid theme", () => {
    expect(getInitialTheme(createStorage({ [THEME_STORAGE_KEY]: "light" }))).toBe("light");
  });

  it("falls back to dark for invalid stored values", () => {
    expect(getInitialTheme(createStorage({ [THEME_STORAGE_KEY]: "sepia" }))).toBe("dark");
  });

  it("handles a throwing localStorage getter", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });
    const root = document.createElement("div");

    expect(getInitialTheme()).toBe("dark");
    expect(() => applyTheme("light", root)).not.toThrow();
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.style.colorScheme).toBe("light");
  });

  it("applies the theme class and persists it", () => {
    const root = document.createElement("div");
    const setItem = vi.fn();
    const storage = { setItem };

    applyTheme("light", root, storage);

    expect(root.classList.contains("dark")).toBe(false);
    expect(root.style.colorScheme).toBe("light");
    expect(setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, "light");
  });

  it("toggles between dark and light", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
  });
});
