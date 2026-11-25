import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button } from "@/components/ui/button";

describe("Button", () => {
  it("renders its content and default variant classes", () => {
    render(<Button>提交代码</Button>);

    const button = screen.getByRole("button", { name: "提交代码" });
    expect(button).toBeInTheDocument();
    expect(button.className).toContain("bg-primary");
  });

  it("supports the outline variant", () => {
    render(<Button variant="outline">取消</Button>);

    expect(screen.getByRole("button", { name: "取消" }).className).toContain("border-input");
  });
});
