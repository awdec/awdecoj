import { createRef } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { undo } from "@codemirror/commands";
import { EditorSelection } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ThemeProvider } from "@/components/theme-provider";
import CodeEditor, { type CodeEditorHandle } from "./code-editor";

const { formatSourceMock, preloadFormatterMock } = vi.hoisted(() => ({
  formatSourceMock: vi.fn(),
  preloadFormatterMock: vi.fn(),
}));
vi.mock("./formatter", () => ({
  formatSource: formatSourceMock,
  preloadFormatter: preloadFormatterMock,
  formatterErrorMessage: () => "格式化失败，请检查代码语法后重试；原文已保留。",
}));

afterEach(cleanup);
beforeEach(() => {
  formatSourceMock.mockReset();
  preloadFormatterMock.mockReset();
});

function editorView(): EditorView {
  const content = screen.getByRole("textbox", { name: "代码编辑器" });
  const view = EditorView.findFromDOM(content);
  if (!view) throw new Error("editor view not found");
  return view;
}

it.each(["cpp20", "python3"] as const)("indents and dedents with Tab in %s", (language) => {
  const change = vi.fn();
  render(
    <ThemeProvider>
      <CodeEditor value={"one\ntwo"} onChange={change} fontSize={14} language={language} />
    </ThemeProvider>,
  );
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  const tab = (shiftKey = false) => fireEvent.keyDown(editor, { key: "Tab", keyCode: 9, shiftKey });
  expect(tab()).toBe(false);
  expect(change).toHaveBeenLastCalledWith("    one\ntwo");
  tab(true);
  expect(change).toHaveBeenLastCalledWith("one\ntwo");
  fireEvent.keyDown(editor, { key: "a", keyCode: 65, ctrlKey: true });
  tab();
  expect(change).toHaveBeenLastCalledWith("    one\n    two");
  tab(true);
  expect(change).toHaveBeenLastCalledWith("one\ntwo");
  fireEvent.keyDown(editor, { key: "ArrowRight", keyCode: 39 });
  fireEvent.keyDown(editor, { key: "Escape", keyCode: 27 });
  expect(tab()).toBe(true);
});

it("reports editor readiness on mount and cleanup", () => {
  const ready = vi.fn();
  const { unmount } = render(
    <ThemeProvider>
      <CodeEditor value="one" onChange={vi.fn()} fontSize={14} onReadyChange={ready} />
    </ThemeProvider>,
  );
  expect(ready).toHaveBeenLastCalledWith(true);
  unmount();
  expect(ready).toHaveBeenLastCalledWith(false);
});

it("uses Mod+Enter for submit instead of the default blank-line command", () => {
  const change = vi.fn();
  const submit = vi.fn();
  render(
    <ThemeProvider>
      <CodeEditor value="one" onChange={change} fontSize={14} onSubmitShortcut={submit} />
    </ThemeProvider>,
  );
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "Enter", keyCode: 13, ctrlKey: true });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(change).not.toHaveBeenCalled();
  expect(editor.textContent).toBe("one");
});

it("keeps the default Mod+Enter blank line when no submit handler exists", () => {
  const change = vi.fn();
  render(
    <ThemeProvider>
      <CodeEditor value="one" onChange={change} fontSize={14} />
    </ThemeProvider>,
  );
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "Enter", keyCode: 13, ctrlKey: true });
  expect(change).toHaveBeenLastCalledWith("one\n");
});

it("formats and immediately saves with Ctrl+S", async () => {
  const original = "int main(){return 0;}";
  const formatted = "int main() {\n    return 0;\n}\n";
  formatSourceMock.mockResolvedValue(formatted);
  const change = vi.fn();
  const save = vi.fn();
  const status = vi.fn();
  render(
    <ThemeProvider>
      <CodeEditor
        value={original}
        onChange={change}
        fontSize={14}
        onSaveShortcut={save}
        onFormatStatusChange={status}
      />
    </ThemeProvider>,
  );

  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });

  await waitFor(() => expect(save).toHaveBeenCalledWith(formatted));
  expect(formatSourceMock).toHaveBeenCalledWith(original, "cpp20");
  expect(change).toHaveBeenLastCalledWith(formatted);
  expect(status).toHaveBeenCalledWith("formatting");
  expect(status).toHaveBeenCalledWith("success", "格式化完成");
});

it("keeps the cursor at the same code position and undoes formatting in one step", async () => {
  const original = "int main(){int x=1;return x;}";
  const formatted = "int main() {\n    int x = 1;\n    return x;\n}\n";
  formatSourceMock.mockResolvedValue(formatted);
  const save = vi.fn();
  render(
    <ThemeProvider>
      <CodeEditor value={original} onChange={vi.fn()} fontSize={14} onSaveShortcut={save} />
    </ThemeProvider>,
  );
  const view = editorView();
  const caret = original.indexOf("return") + 3;
  const selectionFrom = original.indexOf("int x");
  const selectionTo = selectionFrom + "int x".length;
  act(() => {
    view.dispatch({
      selection: EditorSelection.create(
        [EditorSelection.range(selectionFrom, selectionTo), EditorSelection.cursor(caret)],
        1,
      ),
    });
  });

  fireEvent.keyDown(screen.getByRole("textbox", { name: "代码编辑器" }), {
    key: "s",
    keyCode: 83,
    ctrlKey: true,
  });
  await waitFor(() => expect(save).toHaveBeenCalledWith(formatted));

  expect(view.state.doc.toString()).toBe(formatted);
  const { ranges, main } = view.state.selection;
  expect(main.head).toBe(formatted.indexOf("return") + 3);
  expect(main.empty).toBe(true);
  expect(ranges).toHaveLength(2);
  const mappedFrom = formatted.indexOf("int x");
  expect(ranges[0]?.from).toBe(mappedFrom);
  expect(ranges[0]?.to).toBe(mappedFrom + "int x".length);

  act(() => {
    undo(view);
  });
  expect(view.state.doc.toString()).toBe(original);
});

it("warms the formatter on focus only for editors with a save shortcut", async () => {
  const ref = createRef<CodeEditorHandle>();
  const view = (language: "cpp20" | "python3", withSave: boolean) => (
    <ThemeProvider>
      <CodeEditor
        ref={ref}
        value="int x;"
        onChange={vi.fn()}
        fontSize={14}
        language={language}
        onSaveShortcut={withSave ? vi.fn() : undefined}
      />
    </ThemeProvider>
  );
  const { rerender } = render(view("cpp20", false));
  fireEvent.focus(screen.getByRole("textbox", { name: "代码编辑器" }));
  await act(async () => {
    await Promise.resolve();
  });
  expect(preloadFormatterMock).not.toHaveBeenCalled();

  rerender(view("cpp20", true));
  fireEvent.focus(screen.getByRole("textbox", { name: "代码编辑器" }));
  await waitFor(() => expect(preloadFormatterMock).toHaveBeenCalledWith("cpp20"));
  fireEvent.focus(screen.getByRole("textbox", { name: "代码编辑器" }));
  ref.current?.warmFormatter();

  rerender(view("python3", true));
  await waitFor(() => expect(preloadFormatterMock).toHaveBeenCalledWith("python3"));
  expect(preloadFormatterMock).toHaveBeenCalledTimes(2);
});

it("does not overwrite newer edits when an older format operation finishes", async () => {
  const original = "int main(){return 0;}";
  const updated = "int main(){return 1;}";
  let resolveFormat: ((source: string) => void) | null = null;
  formatSourceMock.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        resolveFormat = resolve;
      }),
  );
  const change = vi.fn();
  const save = vi.fn();
  const status = vi.fn();
  const view = (source: string) => (
    <ThemeProvider>
      <CodeEditor
        value={source}
        onChange={change}
        fontSize={14}
        onSaveShortcut={save}
        onFormatStatusChange={status}
      />
    </ThemeProvider>
  );
  const { rerender } = render(view(original));
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });
  await waitFor(() => expect(formatSourceMock).toHaveBeenCalledWith(original, "cpp20"));

  rerender(view(updated));
  await act(async () => {
    resolveFormat?.("int main() {\n    return 0;\n}\n");
    await Promise.resolve();
  });

  await waitFor(() =>
    expect(status).toHaveBeenCalledWith(
      "error",
      "格式化期间代码已修改，请重新格式化；新修改未被覆盖。",
    ),
  );
  expect(save).not.toHaveBeenCalled();
  expect(editor.textContent).toContain(updated);
});

it("saves the latest document immediately and queues formatting on repeated Ctrl+S", async () => {
  const original = "one";
  const updated = "two";
  const formattedUpdated = "two\n";
  let resolveFirst: ((source: string) => void) | null = null;
  formatSourceMock
    .mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockResolvedValueOnce(formattedUpdated);
  const change = vi.fn();
  const save = vi.fn();
  const status = vi.fn();
  const view = (source: string) => (
    <ThemeProvider>
      <CodeEditor
        value={source}
        onChange={change}
        fontSize={14}
        onSaveShortcut={save}
        onFormatStatusChange={status}
      />
    </ThemeProvider>
  );
  const { rerender } = render(view(original));
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });
  await waitFor(() => expect(formatSourceMock).toHaveBeenCalledWith(original, "cpp20"));

  rerender(view(updated));
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });
  expect(save).toHaveBeenCalledWith(updated);
  expect(formatSourceMock).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveFirst?.("one\n");
    await Promise.resolve();
  });
  await waitFor(() => expect(formatSourceMock).toHaveBeenCalledWith(updated, "cpp20"));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith(formattedUpdated));
  expect(change).toHaveBeenLastCalledWith(formattedUpdated);
});

it("cancels a queued format when the language changes", async () => {
  const original = "one";
  const updated = "two";
  const python = "print( 1 )";
  let resolveFirst: ((source: string) => void) | null = null;
  formatSourceMock.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        resolveFirst = resolve;
      }),
  );
  const change = vi.fn();
  const save = vi.fn();
  const status = vi.fn();
  const view = (source: string, language: "cpp20" | "python3") => (
    <ThemeProvider>
      <CodeEditor
        value={source}
        onChange={change}
        fontSize={14}
        language={language}
        onSaveShortcut={save}
        onFormatStatusChange={status}
      />
    </ThemeProvider>
  );
  const { rerender } = render(view(original, "cpp20"));
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });
  await waitFor(() => expect(formatSourceMock).toHaveBeenCalledWith(original, "cpp20"));

  rerender(view(updated, "cpp20"));
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });
  expect(save).toHaveBeenCalledWith(updated);
  rerender(view(python, "python3"));

  await act(async () => {
    resolveFirst?.("one\n");
    await Promise.resolve();
  });
  await waitFor(() =>
    expect(status).toHaveBeenCalledWith("error", "语言已切换，请重新格式化；原文已保留。"),
  );
  expect(formatSourceMock).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalledWith(python);
  expect(editor.textContent).toContain(python);
});

it("keeps and immediately saves the original source when formatting fails", async () => {
  const original = "int main(){ this is not valid C++ }";
  formatSourceMock.mockRejectedValue(new Error("parser error"));
  const change = vi.fn();
  const save = vi.fn();
  const status = vi.fn();
  render(
    <ThemeProvider>
      <CodeEditor
        value={original}
        onChange={change}
        fontSize={14}
        onSaveShortcut={save}
        onFormatStatusChange={status}
      />
    </ThemeProvider>,
  );

  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  fireEvent.keyDown(editor, { key: "s", keyCode: 83, ctrlKey: true });

  await waitFor(() =>
    expect(status).toHaveBeenCalledWith("error", "格式化失败，请检查代码语法后重试；原文已保留。"),
  );
  expect(save).toHaveBeenCalledWith(original);
  expect(change).not.toHaveBeenCalled();
  expect(editor.textContent).toContain(original);
});

it("does not silently format on Ctrl+S when no save handler is provided", () => {
  const change = vi.fn();
  const original = "int main(){return 0;}";
  render(
    <ThemeProvider>
      <CodeEditor value={original} onChange={change} fontSize={14} />
    </ThemeProvider>,
  );
  const editor = screen.getByRole("textbox", { name: "代码编辑器" });
  // fireEvent 返回 false 表示 keymap 返回 true 并 preventDefault，拦截浏览器默认保存弹窗。
  const notPrevented = fireEvent.keyDown(editor, {
    key: "s",
    keyCode: 83,
    ctrlKey: true,
  });
  expect(notPrevented).toBe(false);
  expect(formatSourceMock).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
  expect(editor.textContent).toBe(original);
});

it("reports language extension load failure and supports retry without losing text", async () => {
  const loader = vi
    .fn()
    .mockRejectedValueOnce(new Error("chunk network error"))
    .mockResolvedValueOnce([]);
  render(
    <ThemeProvider>
      <CodeEditor value="int x = 1;" onChange={vi.fn()} fontSize={14} languageLoader={loader} />
    </ThemeProvider>,
  );

  await screen.findByText(/语法高亮加载失败/);
  expect(loader).toHaveBeenCalledTimes(1);
  expect(loader).toHaveBeenCalledWith("cpp20");
  expect(screen.getByRole("textbox", { name: "代码编辑器" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "重试语法高亮" }));
  await waitFor(() => expect(screen.queryByText(/语法高亮加载失败/)).toBeNull());
  expect(loader).toHaveBeenCalledTimes(2);
});

it("reloads the language extension only when language or retry changes, not templates", async () => {
  const loader = vi.fn().mockResolvedValue([]);
  const { rerender } = render(
    <ThemeProvider>
      <CodeEditor value="int x;" onChange={vi.fn()} fontSize={14} languageLoader={loader} />
    </ThemeProvider>,
  );
  await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));

  rerender(
    <ThemeProvider>
      <CodeEditor
        value="int x;"
        onChange={vi.fn()}
        fontSize={14}
        languageLoader={loader}
        templates={[
          {
            id: "t1",
            name: "模板",
            prompt: "tpl",
            language: "cpp20",
            source: "int main() {}",
            createdAt: 1766457600000,
            updatedAt: 1766457600000,
          },
        ]}
      />
    </ThemeProvider>,
  );
  expect(loader).toHaveBeenCalledTimes(1);
});
