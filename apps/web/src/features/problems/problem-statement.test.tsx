import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProblemStatement } from "./problem-statement";

describe("ProblemStatement XSS & sanitization", () => {
  it("strips raw HTML, script tags, and on* event attributes", () => {
    const malicious = [
      "## 题目描述",
      "",
      "<script>window.__xss = 1</script>",
      '<img src="x" onerror="window.__xss = 2" />',
      '<div onclick="window.__xss = 3">clicked</div>',
      '<iframe src="https://evil.example"></iframe>',
      '<svg onload="window.__xss = 4"></svg>',
      "",
      "安全正文内容。",
    ].join("\n");

    const { container } = render(<ProblemStatement markdown={malicious} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror], [onclick], [onload]")).toBeNull();
    expect(container.textContent).toContain("安全正文内容。");
    expect(container.textContent).not.toContain("window.__xss");
  });

  it("intercepts javascript:, data:, and vbscript: protocols in Markdown and KaTeX", () => {
    const malicious = [
      "[js-link](javascript:alert(1))",
      "[data-link](data:text/html,<script>alert(1)</script>)",
      "[vbs-link](vbscript:msgbox(1))",
      "![bad-img](data:image/svg+xml,<svg onload=alert(1)>)",
      "[ok-link](https://example.com/docs)",
      "",
      "$\\href{javascript:alert(1)}{katex}$",
    ].join("\n\n");

    const { container } = render(<ProblemStatement markdown={malicious} />);
    const urls = Array.from(container.querySelectorAll("[href], [src]")).map(
      (el) => el.getAttribute("href") ?? el.getAttribute("src") ?? "",
    );

    for (const url of urls) {
      expect(url.toLowerCase()).not.toMatch(/^\s*(javascript|data|vbscript):/);
    }
    expect(urls).toContain("https://example.com/docs");
    expect(container.querySelector("img")).toBeNull();
  });

  it("preserves legitimate KaTeX math and C++ code blocks", () => {
    const legitimate = [
      "给定 $1 \\le a < b \\le 10^9$。",
      "",
      "```cpp",
      "#include <iostream>",
      "```",
    ].join("\n");

    const { container } = render(<ProblemStatement markdown={legitimate} />);
    expect(container.querySelector(".katex")).not.toBeNull();
    expect(container.textContent).toContain("#include <iostream>");
  });
});
