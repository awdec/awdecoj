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

it("loads the problem only after navigation, even with intent preloading", async () => {
  const root = createRootRoute();
  const list = createRoute({
    getParentRoute: () => root,
    path: "/problems",
    component: () => (
      <ProblemRow
        problem={{
          id: 1,
          code: "P1001",
          slug: "a-plus-b",
          title: "A + B",
          difficulty: "easy",
          tags: [],
          timeLimitMs: 1000,
          memoryLimitMb: 256,
          sampleCount: 1,
          userStatus: "UNTRIED",
        }}
      />
    ),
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
