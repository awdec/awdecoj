import "@testing-library/jest-dom/vitest";

// jsdom does not implement the text geometry APIs CodeMirror uses while
// measuring selection/highlight markers. Keep the defaults empty, as jsdom's
// layout is zero-sized too; browser E2E tests exercise the real implementations.
if (typeof Range !== "undefined") {
  if (typeof Range.prototype.getClientRects !== "function") {
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: () => Object.assign([], { item: () => null }),
    });
  }
  if (typeof Range.prototype.getBoundingClientRect !== "function") {
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        toJSON: () => ({}),
      }),
    });
  }
}
