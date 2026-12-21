import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { expect, it } from "vitest";
import { TagFilter } from "./tag-filter";

it("shows global counts, searches all tags and clears the search on close", () => {
  function Filter() {
    const [value, change] = useState<string[]>([]);
    return (
      <TagFilter
        tags={["数组", "BFS"]}
        counts={{ 数组: 12, BFS: 3 }}
        value={value}
        onChange={change}
      />
    );
  }
  render(<Filter />);
  expect(screen.queryByRole("button", { name: "全部" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "数组" }));
  expect(screen.getByRole("button", { name: "数组" })).toHaveTextContent("数组12");
  const more = screen.getByRole("button", { name: "更多标签" });
  fireEvent.click(more);
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: " bfs " } });
  expect(dialog.queryByRole("button", { name: "数组" })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "BFS" }));
  expect(dialog.getByRole("button", { name: "BFS", pressed: true })).toBeVisible();
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "" } });
  expect(dialog.getAllByRole("button", { pressed: true })).toHaveLength(2);
  fireEvent.click(dialog.getByRole("button", { name: "数组" }));
  fireEvent.click(dialog.getByRole("button", { name: "完成" }));
  fireEvent.click(screen.getByRole("button", { name: "BFS", pressed: true }));
  expect(screen.queryByRole("button", { pressed: true })).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(more);
  expect(screen.getByRole("searchbox")).toHaveValue("");
});
