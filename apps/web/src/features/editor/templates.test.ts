import { describe, expect, it, vi } from "vitest";

import {
  MAX_TEMPLATE_NAME_LENGTH,
  MAX_TEMPLATE_SOURCE_BYTES,
  MAX_TEMPLATES_PER_USER,
  createTemplate,
  deleteTemplate,
  loadTemplates,
  templateStorageKey,
  updateTemplate,
  type TemplateInput,
} from "./templates";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

const input: TemplateInput = {
  name: "  我的 DSU  ",
  language: "cpp20",
  source: "struct DSU {};\n",
};

describe("custom code templates", () => {
  it("creates, loads and isolates templates by user", () => {
    const storage = memoryStorage();
    const created = createTemplate("user-a", input, storage, 100, "template-a");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.template).toMatchObject({
      id: "template-a",
      name: "我的 DSU",
      language: "cpp20",
      source: input.source,
      createdAt: 100,
      updatedAt: 100,
    });
    expect(loadTemplates("user-a", storage)).toHaveLength(1);
    expect(loadTemplates("user-b", storage)).toHaveLength(0);
    expect(storage.data.has(templateStorageKey("user-a"))).toBe(true);
  });

  it("validates names, source size, duplicates and template count", () => {
    const storage = memoryStorage();
    expect(createTemplate("user-a", { ...input, name: " " }, storage).ok).toBe(false);
    expect(
      createTemplate(
        "user-a",
        { ...input, name: "x".repeat(MAX_TEMPLATE_NAME_LENGTH + 1) },
        storage,
      ).ok,
    ).toBe(false);
    expect(
      createTemplate(
        "user-a",
        { ...input, source: "x".repeat(MAX_TEMPLATE_SOURCE_BYTES + 1) },
        storage,
      ).ok,
    ).toBe(false);

    const first = createTemplate("user-a", input, storage, 1, "one");
    expect(first.ok).toBe(true);
    expect(createTemplate("user-a", input, storage, 2, "two").ok).toBe(false);
    expect(createTemplate("user-a", { ...input, language: "python3" }, storage, 2, "two").ok).toBe(
      true,
    );

    for (let index = 2; index < MAX_TEMPLATES_PER_USER; index += 1) {
      const result = createTemplate(
        "user-a",
        { ...input, name: `template-${index}` },
        storage,
        index,
        `id-${index}`,
      );
      expect(result.ok).toBe(true);
    }
    expect(createTemplate("user-a", { ...input, name: "overflow" }, storage).ok).toBe(false);
  });

  it("updates and deletes without changing identity or creation time", () => {
    const storage = memoryStorage();
    const created = createTemplate("user-a", input, storage, 100, "template-a");
    expect(created.ok).toBe(true);

    const updated = updateTemplate(
      "user-a",
      "template-a",
      { name: "新名字", language: "python3", source: "print(1)\n" },
      storage,
      200,
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok || !updated.template) return;
    expect(updated.template).toMatchObject({
      id: "template-a",
      name: "新名字",
      language: "python3",
      createdAt: 100,
      updatedAt: 200,
    });

    const removed = deleteTemplate("user-a", "template-a", storage);
    expect(removed.ok).toBe(true);
    expect(loadTemplates("user-a", storage)).toHaveLength(0);
    expect(deleteTemplate("user-a", "missing", storage).ok).toBe(false);
  });

  it("skips malformed stored entries and contains storage failures", () => {
    const key = templateStorageKey("user-a");
    const storage = memoryStorage({
      [key]: JSON.stringify([
        null,
        { id: "bad", name: "bad", language: "javascript", source: "x" },
        {
          id: "good",
          name: "好模板",
          language: "cpp20",
          source: "int main() {}",
          createdAt: 1,
          updatedAt: 2,
        },
      ]),
    });
    expect(loadTemplates("user-a", storage).map((item) => item.id)).toEqual(["good"]);

    const throwing = {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };
    expect(() => loadTemplates("user-a", throwing)).not.toThrow();
    expect(loadTemplates("user-a", throwing)).toEqual([]);
    expect(createTemplate("user-a", input, throwing).ok).toBe(false);
  });

  it("aborts mutations without writing when existing templates cannot be read", () => {
    const key = templateStorageKey("user-a");
    const storage = memoryStorage();
    const created = createTemplate("user-a", input, storage, 100, "template-a");
    expect(created.ok).toBe(true);
    const before = storage.data.get(key);
    const readFailure = {
      getItem: () => {
        throw new DOMException("read failed", "SecurityError");
      },
      setItem: (key: string, value: string) => storage.setItem(key, value),
    };

    expect(createTemplate("user-a", { ...input, name: "模板 B" }, readFailure)).toMatchObject({
      ok: false,
      error: expect.stringContaining("读取失败"),
    });
    expect(updateTemplate("user-a", "template-a", input, readFailure).ok).toBe(false);
    expect(deleteTemplate("user-a", "template-a", readFailure).ok).toBe(false);
    expect(storage.data.get(key)).toBe(before);

    storage.data.set(key, "{broken-json");
    expect(createTemplate("user-a", { ...input, name: "模板 B" }, storage).ok).toBe(false);
    expect(storage.data.get(key)).toBe("{broken-json");
  });

  it("does not throw when generating an id is unavailable", () => {
    const storage = memoryStorage();
    const randomUUID = vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
      throw new Error("unavailable");
    });
    const result = createTemplate("user-a", input, storage, 100);
    randomUUID.mockRestore();
    expect(result.ok).toBe(true);
  });
});
