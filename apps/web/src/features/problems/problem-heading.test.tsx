import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { ProblemHeading } from "./problem-heading";

it("keeps the problem code, difficulty and tags together below the title", () => {
  const problem = {
    code: "P1004",
    title: "示例题目",
    difficulty: "easy" as const,
    tags: ["数组", "排序"],
  };
  const { rerender } = render(<ProblemHeading problem={problem} solved={false} />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("示例题目");
  expect(screen.queryByText("已通过")).toBeNull();
  const metadata = screen.getByLabelText("题目信息");
  expect(Array.from(metadata.children, (node) => node.textContent)).toEqual([
    "P1004",
    "简单",
    "数组",
    "排序",
  ]);
  rerender(<ProblemHeading problem={problem} solved />);
  expect(screen.getByText("已通过")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("示例题目");
});
