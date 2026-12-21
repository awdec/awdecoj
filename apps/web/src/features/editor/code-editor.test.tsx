import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ThemeProvider } from "@/components/theme-provider";
import CodeEditor from "./code-editor";

afterEach(cleanup);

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
