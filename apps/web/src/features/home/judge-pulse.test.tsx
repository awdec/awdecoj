import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { JudgePulse } from "./judge-pulse";

afterEach(cleanup);

it("shows the peak, both hourly series and keyboard detail", () => {
  render(
    <JudgePulse
      buckets={[
        { hour: "2026-12-21T08:00:00Z", finished: 5, accepted: 2 },
        { hour: "2026-12-21T09:00:00Z", finished: 7, accepted: 6 },
      ]}
    />,
  );
  expect(screen.getByText("66.7%")).toBeVisible();
  expect(screen.getByText(/峰值 .*7 次/)).toBeVisible();
  expect(screen.getByRole("img").querySelectorAll("polyline")).toHaveLength(2);
  const slider = screen.getByRole("slider");
  fireEvent.focus(slider);
  expect(screen.getByRole("tooltip")).toHaveTextContent("判题 7 · 通过 6");
  fireEvent.change(slider, { target: { value: "0" } });
  expect(screen.getByRole("tooltip")).toHaveTextContent("判题 5 · 通过 2");
  fireEvent.keyDown(slider, { key: "Escape" });
  expect(screen.queryByRole("tooltip")).toBeNull();
});

it("leaves an empty day free of artificial activity", () => {
  render(<JudgePulse buckets={[{ hour: "2026-12-21T08:00:00Z", finished: 0, accepted: 0 }]} />);
  expect(screen.getByText("暂无判题记录")).toBeVisible();
  expect(screen.getByText("—")).toBeVisible();
  expect(screen.getByRole("img").querySelector("polyline")).toBeNull();
});
