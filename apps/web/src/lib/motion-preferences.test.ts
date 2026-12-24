import { describe, expect, it } from "vitest";

import {
  ENTRY_EASE,
  getEntryInitial,
  getScrollBehavior,
  getStaggerDelay,
  shouldAnimateLayout,
} from "./motion-preferences";

describe("motion preferences", () => {
  it("disables layout animation when reduced motion is requested", () => {
    expect(shouldAnimateLayout(true)).toBe(false);
    expect(shouldAnimateLayout(false)).toBe(true);
    expect(shouldAnimateLayout(null)).toBe(true);
  });

  it("avoids smooth scrolling when reduced motion is requested", () => {
    expect(getScrollBehavior(true)).toBe("auto");
    expect(getScrollBehavior(false)).toBe("smooth");
    expect(getScrollBehavior(null)).toBe("smooth");
  });

  it("skips entry offsets and stagger delays when reduced motion is requested", () => {
    expect(ENTRY_EASE).toEqual([0.22, 1, 0.36, 1]);
    expect(getEntryInitial(true, { opacity: 0, y: 12 })).toBe(false);
    expect(getEntryInitial(false, { opacity: 0, y: 12 })).toEqual({ opacity: 0, y: 12 });
    expect(getEntryInitial(null, { opacity: 0, scale: 0.9 })).toEqual({ opacity: 0, scale: 0.9 });
    expect(getStaggerDelay(true, 3, 0.05, 0.1)).toBe(0);
    expect(getStaggerDelay(false, 2, 0.05, 0.1)).toBeCloseTo(0.2);
    expect(getStaggerDelay(null, 1, 0.04)).toBeCloseTo(0.04);
  });
});
