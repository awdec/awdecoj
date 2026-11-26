import { describe, expect, it } from "vitest";

import { sanitizePlainText, sanitizeUrl } from "./sanitize";

describe("sanitizeUrl", () => {
  it("allows safe protocols and relative URLs", () => {
    expect(sanitizeUrl("https://example.com/guide")).toBe("https://example.com/guide");
    expect(sanitizeUrl("http://127.0.0.1:8080/api")).toBe("http://127.0.0.1:8080/api");
    expect(sanitizeUrl("mailto:oj@example.com")).toBe("mailto:oj@example.com");
    expect(sanitizeUrl("/problems/a-plus-b")).toBe("/problems/a-plus-b");
    expect(sanitizeUrl("#samples")).toBe("#samples");
  });

  it("blocks javascript:, data:, vbscript:, and protocol-relative URLs", () => {
    expect(sanitizeUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeUrl("  JaVa\tScRiPt:alert(1) ")).toBe("");
    expect(sanitizeUrl("&#106;avascript:alert(1)")).toBe("");
    expect(sanitizeUrl("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(sanitizeUrl("data:image/svg+xml,<svg onload=alert(1)>")).toBe("");
    expect(sanitizeUrl("vbscript:msgbox(1)")).toBe("");
    expect(sanitizeUrl("//evil.example/payload.js")).toBe("");
  });
});

describe("sanitizePlainText", () => {
  it("strips scripts, HTML tags, event attributes, and dangerous protocols", () => {
    const dirty = [
      "Hello",
      "<script>window.__xss=1</script>",
      '<img src=x onerror="alert(1)">',
      "onclick=alert(2)",
      "javascript:alert(3)",
      "data:text/html,hi",
      "vbscript:x",
    ].join(" ");
    const clean = sanitizePlainText(dirty);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/on\w+=/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toMatch(/data:text\/html/i);
    expect(clean).not.toMatch(/vbscript:/i);
    expect(clean).toContain("Hello");
  });

  it("preserves legitimate prose inequalities and optional newlines", () => {
    expect(sanitizePlainText("a < b && test data: 42")).toBe("a < b && test data: 42");
    expect(sanitizePlainText("line1\r\nline2", { allowNewlines: true })).toBe("line1\nline2");
  });
});
