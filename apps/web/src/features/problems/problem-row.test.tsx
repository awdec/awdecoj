import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { ProblemRow } from "./problem-row";
import type { ProblemSummary } from "./types";

function renderRow(problem: ProblemSummary) {
  const root = createRootRoute();
  const list = createRoute({
    getParentRoute: () => root,
    path: "/problems",
    component: () => <ProblemRow problem={problem} />,
  });
  const detail = createRoute({
    getParentRoute: () => root,
    path: "/problems/$slug",
    component: () => <div>题面</div>,
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/problems"] }),
    routeTree: root.addChildren([list, detail]),
  });
  return render(<RouterProvider router={router} />);
}

const baseProblem: ProblemSummary = {
  id: 1,
  code: "P1001",
  slug: "a-plus-b",
  title: "A + B",
  difficulty: "easy",
  tags: ["入门"],
  timeLimitMs: 1000,
  memoryLimitMb: 256,
  sampleCount: 1,
  userStatus: "UNTRIED",
};

it("loads the problem only after navigation, even with intent preloading", async () => {
  const root = createRootRoute();
  const list = createRoute({
    getParentRoute: () => root,
    path: "/problems",
    component: () => <ProblemRow problem={{ ...baseProblem, tags: [] }} />,
  });
  const loader = vi.fn(() => "题面");
  const detail = createRoute({
    getParentRoute: () => root,
    path: "/problems/$slug",
    loader,
    component: () => <div>题面</div>,
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/problems"] }),
    routeTree: root.addChildren([list, detail]),
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
  });
  render(<RouterProvider router={router} />);
  const link = await screen.findByRole("link");
  fireEvent.focus(link);
  fireEvent.mouseEnter(link);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(loader).not.toHaveBeenCalled();
  fireEvent.click(link);
  await waitFor(() => expect(loader).toHaveBeenCalledOnce());
  expect(await screen.findByText("题面")).toBeVisible();
});

it("renders long problem codes inside an adaptive truncating badge with full title tooltip", async () => {
  const longCode = "ICPC_2025_SHANGHAI_REGIONAL_0001";
  const { container } = renderRow({
    ...baseProblem,
    code: longCode,
    userStatus: "SOLVED",
  });

  const codeText = await screen.findByText(longCode);
  expect(codeText).toHaveClass("truncate");
  expect(codeText.parentElement).toHaveAttribute("title", longCode);
  expect(codeText.parentElement).toHaveClass("max-w-28", "sm:max-w-44");
  expect(screen.getByTitle("已通过")).toBeInTheDocument();
  expect(screen.getByText("已通过")).toHaveClass("sr-only");
  const badges = Array.from(container.querySelectorAll('[data-slot="badge"]'));
  expect(badges.some((badge) => badge.textContent === "已通过")).toBe(false);
});

it("renders attempted status with left yellow indicator only and no redundant badge", async () => {
  const { container } = renderRow({
    ...baseProblem,
    userStatus: "ATTEMPTED",
  });

  expect(await screen.findByTitle("尝试中")).toBeInTheDocument();
  expect(screen.getByText("尝试中")).toHaveClass("sr-only");
  const badges = Array.from(container.querySelectorAll('[data-slot="badge"]'));
  expect(badges.some((badge) => badge.textContent === "尝试中")).toBe(false);
});
