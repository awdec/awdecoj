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
  it("uses v3 userId, slug and language in the key", () => {
    expect(draftKey("user-1", "a-plus-b", "cpp20")).toBe(
      "modern-oj:draft:v3:user-1:a-plus-b:cpp20",
    );
  });

  it("saves and loads a draft", () => {
    const storage = memoryStorage();
    const saved = saveDraft("u1", "a-plus-b", "int main() {}", storage, 1_700_000_000_000);

    expect(saved).toEqual({ source: "int main() {}", updatedAt: 1_700_000_000_000 });
    expect(loadDraft("u1", "a-plus-b", storage)).toEqual(saved);
  });

  it("returns null for missing or malformed drafts", () => {
    expect(loadDraft("u1", "a-plus-b", memoryStorage())).toBeNull();
    expect(
      loadDraft("u1", "a-plus-b", memoryStorage({ [draftKey("u1", "a-plus-b")]: "not json" })),
    ).toBeNull();
    expect(
      loadDraft("u1", "a-plus-b", memoryStorage({ [draftKey("u1", "a-plus-b")]: '{"source": 1}' })),
    ).toBeNull();
  });

  it("clears a draft", () => {
    const storage = memoryStorage();
    saveDraft("u1", "a-plus-b", "code", storage);
    clearDraft("u1", "a-plus-b", storage);
    expect(loadDraft("u1", "a-plus-b", storage)).toBeNull();
  });

  it("handles a throwing localStorage getter", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });

    expect(loadDraft("u1", "a-plus-b")).toBeNull();
    expect(saveDraft("u1", "a-plus-b", "code")).toBeNull();
    expect(() => clearDraft("u1", "a-plus-b")).not.toThrow();
  });

  it("reports failure when storage throws", () => {
    const storage = {
      setItem: vi.fn(() => {
        throw new Error("quota exceeded");
      }),
    };

    expect(saveDraft("u1", "a-plus-b", "code", storage)).toBeNull();
  });

  it("returns the saved draft even when the clock is fixed", () => {
    const storage = memoryStorage();
    const draft = saveDraft("u1", "a-plus-b", "// note", storage, 123);
    expect(draft?.updatedAt).toBe(123);
    expect(loadDraft("u1", "a-plus-b", storage)?.source).toBe("// note");
  });

  it("isolates drafts across users and languages", () => {
    const storage = memoryStorage();
    saveDraft("u1", "a-plus-b", "// u1 cpp", storage, 100, "cpp20");
    saveDraft("u1", "a-plus-b", "# u1 py", storage, 150, "python3");
    saveDraft("u2", "a-plus-b", "// u2 cpp", storage, 200, "cpp20");

    expect(loadDraft("u1", "a-plus-b", storage, "cpp20")?.source).toBe("// u1 cpp");
    expect(loadDraft("u1", "a-plus-b", storage, "python3")?.source).toBe("# u1 py");
    expect(loadDraft("u2", "a-plus-b", storage, "cpp20")?.source).toBe("// u2 cpp");
    expect(loadDraft("u2", "a-plus-b", storage, "python3")).toBeNull();
  });
});
