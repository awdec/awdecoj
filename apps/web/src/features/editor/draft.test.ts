import { describe, expect, it, vi } from "vitest";

import { clearDraft, draftKey, loadDraft, saveDraft } from "./draft";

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

describe("draft storage", () => {
  it("uses problem id and language in the key", () => {
    expect(draftKey(7, "cpp20")).toBe("modern-oj:draft:7:cpp20");
  });

  it("saves and loads a draft", () => {
    const storage = memoryStorage();
    const saved = saveDraft(1, "int main() {}", storage, 1_700_000_000_000);

    expect(saved).toEqual({ source: "int main() {}", updatedAt: 1_700_000_000_000 });
    expect(loadDraft(1, storage)).toEqual(saved);
  });

  it("returns null for missing or malformed drafts", () => {
    expect(loadDraft(2, memoryStorage())).toBeNull();
    expect(loadDraft(2, memoryStorage({ [draftKey(2)]: "not json" }))).toBeNull();
    expect(loadDraft(2, memoryStorage({ [draftKey(2)]: '{"source": 1}' }))).toBeNull();
  });

  it("clears a draft", () => {
    const storage = memoryStorage();
    saveDraft(3, "code", storage);
    clearDraft(3, storage);
    expect(loadDraft(3, storage)).toBeNull();
  });

  it("reports failure when storage throws", () => {
    const storage = {
      setItem: vi.fn(() => {
        throw new Error("quota exceeded");
      }),
    };

    expect(saveDraft(4, "code", storage)).toBeNull();
  });

  it("returns the saved draft even when the clock is fixed", () => {
    const storage = memoryStorage();
    const draft = saveDraft(5, "// note", storage, 123);
    expect(draft?.updatedAt).toBe(123);
    expect(loadDraft(5, storage)?.source).toBe("// note");
  });
});
