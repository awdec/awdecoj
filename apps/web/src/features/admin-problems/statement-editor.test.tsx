import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { StatementEditor } from "./statement-editor";
import { ProblemStatement } from "@/features/problems/problem-statement";

vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: () => true }));
const url = "/api/v1/statement-images/" + "a".repeat(64) + ".png";
function Editor() {
  const [value, setValue] = useState("前后");
  return <StatementEditor value={value} onChange={setValue} onUploadingChange={() => {}} />;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("inserts a chosen image at the caret and previews it", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ url }, { status: 201 })));
  render(<Editor />);
  const editor = screen.getByLabelText("题面 Markdown") as HTMLTextAreaElement;
  editor.setSelectionRange(1, 1);
  fireEvent.change(screen.getByLabelText("选择题面图片"), {
    target: { files: [new File(["x"], "图.png", { type: "image/png" })] },
  });
  expect(await screen.findByRole("img")).toHaveAttribute("src", url);
  expect(editor.value.trim()).toBe("前\n\n![图](" + url + ")\n\n后");
});
it("preserves text when pasted image upload fails", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status: 415 })));
  render(<Editor />);
  const editor = screen.getByLabelText("题面 Markdown");
  fireEvent.paste(editor, {
    clipboardData: { files: [new File(["x"], "x.png", { type: "image/png" })] },
  });
  await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
  expect(editor).toHaveValue("前后");
});
it("scopes public images to the active problem", () => {
  render(<ProblemStatement markdown={`![图](${url})`} problemSlug="a-plus-b" />);
  expect(screen.getByRole("img")).toHaveAttribute("src", url + "?problem=a-plus-b");
});

it("pastes the actual file and rejects oversized images before upload", async () => {
  const upload = vi.fn().mockResolvedValue(Response.json({ url }, { status: 201 }));
  vi.stubGlobal("fetch", upload);
  render(<Editor />);
  const editor = screen.getByLabelText("题面 Markdown");
  const paste = (file: File) => fireEvent.paste(editor, { clipboardData: { files: [file] } });
  paste(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }));
  expect(upload).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toBeVisible();
  const file = new File(["x"], "图.png", { type: "image/png" });
  paste(file);
  expect(upload).toHaveBeenCalledWith(
    "/api/v1/admin/statement-images",
    expect.objectContaining({ body: file, method: "POST" }),
  );
  expect(await screen.findByRole("img")).toHaveAttribute("src", url);
  expect(screen.queryByRole("alert")).toBeNull();
});
