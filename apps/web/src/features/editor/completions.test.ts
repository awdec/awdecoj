import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import type { CodeTemplate } from "./templates";
import {
  competitionCompletionExtension,
  getCompetitionCompletionSource,
  getCompetitionCompletions,
  getCustomTemplateCompletions,
  prefixDocumentWordCompletionSource,
} from "./completions";

afterEach(() => {
  document.body.innerHTML = "";
});

const cppTemplate: CodeTemplate = {
  id: "template-dsu",
  name: "并查集模板",
  prompt: "dsu",
  language: "cpp20",
  source: "struct DSU {\n    // user template\n};\n",
  createdAt: 1,
  updatedAt: 2,
};

describe("competition completions", () => {
  it("provides ordinary C++ and Python identifiers and one-line statements", () => {
    const cppLabels = getCompetitionCompletions("cpp20").map((item) => item.label);
    const pythonLabels = getCompetitionCompletions("python3").map((item) => item.label);

    expect(cppLabels).toEqual(
      expect.arrayContaining([
        "push_back",
        "emplace_back",
        "lower_bound",
        "ios::sync_with_stdio(false);",
        "cin.tie(nullptr);",
      ]),
    );
    expect(pythonLabels).toEqual(
      expect.arrayContaining([
        "append",
        "bisect.bisect_left",
        "heapq.heappush",
        "sys.stdin.buffer.read().split()",
      ]),
    );
    expect(cppLabels.some((label) => label.includes("struct DSU"))).toBe(false);
    expect(
      getCompetitionCompletions("cpp20").every(
        (item) => item.apply === item.label && !item.label.includes("#{"),
      ),
    ).toBe(true);
  });

  it("matches a typed identifier prefix and inserts the completed identifier", async () => {
    const source = getCompetitionCompletionSource("cpp20");
    const state = EditorState.create({ doc: "push" });
    const result = await source(new CompletionContext(state, 4, false));

    expect(result?.from).toBe(0);
    expect(result?.options.map((option) => option.label)).toContain("push_back");
    expect(result?.options.every((option) => option.label.startsWith("push"))).toBe(true);

    const option = result?.options.find((item) => item.label === "push_back");
    expect(option?.apply).toBe("push_back");
    const view = new EditorView({ state, parent: document.body });
    try {
      if (typeof option?.apply !== "string") throw new Error("missing text completion");
      view.dispatch({ changes: { from: 0, to: 4, insert: option.apply } });
      expect(view.state.doc.toString()).toBe("push_back");
    } finally {
      view.destroy();
    }
  });

  it("matches C++ scope and Python dotted prefixes", async () => {
    const cppSource = getCompetitionCompletionSource("cpp20");
    const cppState = EditorState.create({ doc: "ios::" });
    const cppResult = await cppSource(new CompletionContext(cppState, 5, false));
    expect(cppResult?.from).toBe(0);
    expect(cppResult?.options.map((option) => option.label)).toContain(
      "ios::sync_with_stdio(false);",
    );

    const pythonSource = getCompetitionCompletionSource("python3");
    const pythonState = EditorState.create({ doc: "heapq." });
    const pythonResult = await pythonSource(new CompletionContext(pythonState, 6, false));
    expect(pythonResult?.from).toBe(0);
    expect(pythonResult?.options.map((option) => option.label)).toContain("heapq.heappush");

    const memberState = EditorState.create({ doc: "values.push" });
    const memberResult = await cppSource(new CompletionContext(memberState, 11, false));
    expect(memberResult?.from).toBe(7);
    expect(memberResult?.options.map((option) => option.label)).toContain("push_back");
  });

  it("shows a custom template name while matching and replacing its prompt", async () => {
    const source = getCompetitionCompletionSource("cpp20", [cppTemplate]);
    const state = EditorState.create({ doc: "ds" });
    const result = await source(new CompletionContext(state, 2, false));
    const option = result?.options.find((item) => item.label === "dsu");

    expect(result?.from).toBe(0);
    expect(option).toMatchObject({
      label: "dsu",
      displayLabel: "并查集模板",
      apply: cppTemplate.source,
      section: "我的模板",
    });
    const view = new EditorView({ state, parent: document.body });
    try {
      if (typeof option?.apply !== "string") throw new Error("missing template completion");
      view.dispatch({ changes: { from: result!.from, to: 2, insert: option.apply } });
      expect(view.state.doc.toString()).toBe(cppTemplate.source);
      expect(view.state.doc.toString()).not.toContain("dsu");
    } finally {
      view.destroy();
    }
  });

  it("filters custom templates by language and excludes legacy entries without prompts", () => {
    const templates: CodeTemplate[] = [
      cppTemplate,
      { ...cppTemplate, id: "legacy", prompt: "" },
      { ...cppTemplate, id: "python", language: "python3" },
    ];
    const completions = getCustomTemplateCompletions(templates, "cpp20");
    expect(completions).toHaveLength(1);
    expect(completions[0]).toMatchObject({ label: "dsu", displayLabel: "并查集模板" });
  });

  it("includes a legacy template after its prompt is edited", () => {
    const legacy: CodeTemplate = { ...cppTemplate, id: "legacy", prompt: "" };
    expect(getCustomTemplateCompletions([legacy], "cpp20")).toHaveLength(0);
    const edited = { ...legacy, prompt: "dsu" };
    expect(getCustomTemplateCompletions([edited], "cpp20")).toHaveLength(1);
  });

  it("supports explicit empty completion and one-character or digit-led prompts", async () => {
    const single: CodeTemplate = { ...cppTemplate, id: "single", name: "单字符模板", prompt: "x" };
    const digit: CodeTemplate = { ...cppTemplate, id: "digit", name: "数字模板", prompt: "123" };
    const qualifiedDigit: CodeTemplate = {
      ...cppTemplate,
      id: "qualified-digit",
      name: "限定数字模板",
      prompt: "foo.123",
    };
    const source = getCompetitionCompletionSource("cpp20", [
      cppTemplate,
      single,
      digit,
      qualifiedDigit,
    ]);
    const emptyState = EditorState.create({ doc: "" });
    expect(await source(new CompletionContext(emptyState, 0, false))).toBeNull();
    const explicit = await source(new CompletionContext(emptyState, 0, true));
    expect(explicit?.options.length).toBeGreaterThan(5);
    expect(explicit?.options.some((option) => option.displayLabel === "并查集模板")).toBe(true);

    const shortState = EditorState.create({ doc: "x" });
    const shortResult = await source(new CompletionContext(shortState, 1, false));
    expect(shortResult?.from).toBe(0);
    expect(shortResult?.options.some((option) => option.displayLabel === "单字符模板")).toBe(true);

    for (const [text, name] of [
      ["123", "数字模板"],
      ["foo.123", "限定数字模板"],
    ] as const) {
      const state = EditorState.create({ doc: text });
      for (const explicitInput of [false, true]) {
        const result = await source(new CompletionContext(state, text.length, explicitInput));
        expect(result?.from).toBe(0);
        expect(result?.options.some((option) => option.displayLabel === name)).toBe(true);
      }
    }
  });

  it("does not append options when explicit input has no matching prefix", async () => {
    const source = getCompetitionCompletionSource("cpp20", [cppTemplate]);
    const digitState = EditorState.create({ doc: "123" });
    expect(await source(new CompletionContext(digitState, 3, true))).toBeNull();
    const punctuationState = EditorState.create({ doc: "(" });
    expect(await source(new CompletionContext(punctuationState, 1, true))).toBeNull();
  });

  it("keeps document-word completions prefix-only", async () => {
    const state = EditorState.create({ doc: "repush\npush_back\npush" });
    const result = await prefixDocumentWordCompletionSource(
      new CompletionContext(state, state.doc.length, false),
    );
    expect(result?.options.length).toBeGreaterThan(0);
    expect(result?.options.every((option) => option.label.startsWith("push"))).toBe(true);
    expect(result?.options.map((option) => option.label)).not.toContain("repush");
  });

  it("keeps source identity stable until the template list changes", () => {
    const templates = [cppTemplate];
    expect(getCompetitionCompletionSource("cpp20", templates)).toBe(
      getCompetitionCompletionSource("cpp20", templates),
    );
    expect(getCompetitionCompletionSource("cpp20")).toBe(getCompetitionCompletionSource("cpp20"));
    expect(getCompetitionCompletionSource("cpp20", templates)).not.toBe(
      getCompetitionCompletionSource("cpp20", [cppTemplate]),
    );
  });

  it("adds curated and document-word sources through language data", () => {
    const state = EditorState.create({
      doc: "int value;",
      extensions: [competitionCompletionExtension("cpp20", [cppTemplate])],
    });
    const sources = state.languageDataAt("autocomplete", 0);
    expect(sources.length).toBeGreaterThanOrEqual(2);
  });
});
