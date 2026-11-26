import { describe, expect, it } from "vitest";

import { draftKey, listDrafts, saveDraft } from "./draft";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    clear: () => map.clear(),
  } as Storage;
}

describe("listDrafts", () => {
  it("returns only this user's drafts, most recently edited first", () => {
    const storage = memoryStorage();
    saveDraft("u1", "a-plus-b", "int main(){}", storage, 1_000, "cpp20");
    saveDraft("u1", "grid-walk", "print(1)", storage, 2_000, "python3");
    saveDraft("u2", "someone-else", "int main(){}", storage, 3_000, "cpp20");

    const drafts = listDrafts("u1", storage);
    expect(drafts.map((d) => [d.slug, d.language, d.updatedAt])).toEqual([
      ["grid-walk", "python3", 2_000],
      ["a-plus-b", "cpp20", 1_000],
    ]);
    expect(drafts[0]?.sourceLength).toBe("print(1)".length);
  });

  it("skips empty, malformed and foreign entries instead of throwing", () => {
    const storage = memoryStorage();
    storage.setItem(
      draftKey("u1", "blank", "cpp20"),
      JSON.stringify({ source: "  \n", updatedAt: 5 }),
    );
    storage.setItem(draftKey("u1", "broken", "cpp20"), "{not json");
    storage.setItem(
      draftKey("u1", "unsupported", "java8" as never),
      JSON.stringify({ source: "x", updatedAt: 5 }),
    );
    storage.setItem("modern-oj:draft:v3:u1:extra:cpp20:junk", "{}");
    storage.setItem("modern-oj:theme", "dark");

    expect(listDrafts("u1", storage)).toEqual([]);
    expect(listDrafts("nobody", storage)).toEqual([]);
  });
});
