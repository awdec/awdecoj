import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { pythonLanguageSupport } from "./python-language";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

function mountPython(doc: string): EditorView {
  const parent = document.createElement("div");
  document.body.append(parent);
  const view = new EditorView({
    state: EditorState.create({ doc, extensions: [pythonLanguageSupport()] }),
    parent,
  });
  views.push(view);
  return view;
}

describe("pythonLanguageSupport", () => {
  it("highlights keywords, builtins, strings, numbers, comments and decorators", () => {
    const view = mountPython(
      '@decorator\ndef foo(x: int):\n    # note\n    return print("hi", 42)\n',
    );
    expect(view.dom.querySelector(".cm-py-decorator")?.textContent).toBe("@decorator");
    const keywords = Array.from(view.dom.querySelectorAll(".cm-py-keyword")).map(
      (node) => node.textContent,
    );
    expect(keywords).toEqual(expect.arrayContaining(["def", "return"]));
    const builtins = Array.from(view.dom.querySelectorAll(".cm-py-builtin")).map(
      (node) => node.textContent,
    );
    expect(builtins).toContain("print");
    expect(view.dom.querySelector(".cm-py-comment")?.textContent).toBe("# note");
    expect(view.dom.querySelector(".cm-py-string")?.textContent).toBe('"hi"');
    expect(view.dom.querySelector(".cm-py-number")?.textContent).toBe("42");
  });

  it("indents four extra spaces after a colon line and keeps base indent otherwise", () => {
    const colonView = mountPython("def main():\n    if True:");
    colonView.dispatch({ selection: { anchor: colonView.state.doc.length } });
    const content = colonView.contentDOM;
    content.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(colonView.state.doc.toString()).toBe("def main():\n    if True:\n        ");

    const plainView = mountPython("    x = 1");
    plainView.dispatch({ selection: { anchor: plainView.state.doc.length } });
    plainView.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(plainView.state.doc.toString()).toBe("    x = 1\n    ");
  });
});
