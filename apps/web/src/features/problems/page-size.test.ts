import { expect, it } from "vitest";
import { fitPageSize, pageForOffset } from "./page-size";

it("fits only complete rows and counts gaps only between rows", () => {
  expect(fitPageSize(260, 80, 10)).toBe(3);
  expect(fitPageSize(259, 80, 10)).toBe(2);
  expect(fitPageSize(45, 80, 10)).toBe(1);
  expect(fitPageSize(9999, 80, 10)).toBe(50);
});

it("keeps the former first problem in view when the viewport changes", () => {
  expect(pageForOffset(12, 4)).toBe(4);
  expect(pageForOffset(12, 8)).toBe(2);
  expect(pageForOffset(0, 0)).toBe(1);
});
