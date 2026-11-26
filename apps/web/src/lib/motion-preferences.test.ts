import { describe, expect, it } from "vitest";

import { getScrollBehavior, shouldAnimateLayout } from "./motion-preferences";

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
});
