import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { TagBadge } from "./tag-badge";

afterEach(cleanup);

it("colors source tags yellow, year tags blue and algorithm tags green", () => {
  render(
    <>
      <TagBadge tag="ECNU" />
      <TagBadge tag="2025" />
      <TagBadge tag="动态规划" />
    </>,
  );
  const source = screen.getByText("ECNU");
  const year = screen.getByText("2025");
  const algorithm = screen.getByText("动态规划");
  expect(source).toHaveAttribute("data-category", "source");
  expect(source).toHaveClass("bg-warning/12", "text-warning");
  expect(year).toHaveAttribute("data-category", "year");
  expect(year).toHaveClass("bg-primary/12", "text-primary");
  expect(algorithm).toHaveAttribute("data-category", "algorithm");
  expect(algorithm).toHaveClass("bg-success/12", "text-success");
});

it("exposes the category through a tooltip instead of color alone", () => {
  render(
    <>
      <TagBadge tag="ECNU" />
      <TagBadge tag="2025" />
      <TagBadge tag="BFS" />
    </>,
  );
  expect(screen.getByText("ECNU")).toHaveAttribute("title", "来源标签");
  expect(screen.getByText("2025")).toHaveAttribute("title", "年份标签");
  expect(screen.getByText("BFS")).toHaveAttribute("title", "算法标签");
});
