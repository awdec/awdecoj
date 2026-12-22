import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import {
  competitionCompletionExtension,
  getCompetitionCompletionSource,
  getCompetitionCompletions,
  getCompetitionSnippets,
} from "./completions";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("competition completions", () => {
  it("provides common C++ and Python algorithm snippets", () => {
    const cppLabels = getCompetitionSnippets("cpp20").map((item) => item.label);
    const pythonLabels = getCompetitionSnippets("python3").map((item) => item.label);

    expect(cppLabels).toEqual(
      expect.arrayContaining(["main", "lower_bound", "dsu", "bfs", "dijkstra"]),
    );
    expect(pythonLabels).toEqual(
      expect.arrayContaining(["main", "bisect_left", "dsu", "bfs", "dijkstra"]),
    );
    expect(getCompetitionSnippets("cpp20").every((item) => item.template.length > 0)).toBe(true);
    expect(getCompetitionSnippets("python3").every((item) => item.detail.length > 0)).toBe(true);
  });

  it("matches the token before the cursor and supports explicit empty completion", async () => {
    const source = getCompetitionCompletionSource("cpp20");
    const state = EditorState.create({ doc: "dsu" });
    const result = await source(new CompletionContext(state, 3, false));

    expect(result?.from).toBe(0);
    expect(result?.options.map((option) => option.label)).toContain("dsu");

    const emptyState = EditorState.create({ doc: "" });
    expect(await source(new CompletionContext(emptyState, 0, false))).toBeNull();
    const explicit = await source(new CompletionContext(emptyState, 0, true));
    expect(explicit?.options.length).toBeGreaterThan(5);
  });

  it("does not open implicitly for a single character", async () => {
    const source = getCompetitionCompletionSource("python3");
    const state = EditorState.create({ doc: "d" });
    expect(await source(new CompletionContext(state, 1, false))).toBeNull();
  });

  it("adds snippet and document-word sources through language data", () => {
    const state = EditorState.create({
      doc: "int value;",
      extensions: [competitionCompletionExtension("cpp20")],
    });
    const sources = state.languageDataAt("autocomplete", 0);
    expect(sources.length).toBeGreaterThanOrEqual(2);
  });

  it("expands every curated snippet without leaking placeholder markers", () => {
    for (const language of ["cpp20", "python3"] as const) {
      for (const completion of getCompetitionCompletions(language)) {
        const view = new EditorView({
          state: EditorState.create({ doc: "" }),
          parent: document.body,
        });
        try {
          if (typeof completion.apply !== "function") {
            throw new Error(`${completion.label} is not a snippet`);
          }
          completion.apply(view, completion, 0, 0);
          const source = view.state.doc.toString();
          expect(source.length).toBeGreaterThan(0);
          expect(source).not.toContain("#{");
        } finally {
          view.destroy();
        }
      }
    }
  });
});
