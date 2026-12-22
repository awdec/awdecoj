import { describe, expect, it } from "vitest";

import { FormatterLoadError, formatterErrorMessage } from "./formatter";

describe("formatter error messages", () => {
  it("distinguishes WASM loading failures from source parser failures", () => {
    const loadMessage = formatterErrorMessage(new FormatterLoadError());
    expect(loadMessage).toContain("格式化器加载失败");
    expect(loadMessage).toContain("网络连接");
    expect(loadMessage).not.toContain("代码语法");

    expect(formatterErrorMessage(new Error("parser failed"))).toContain("代码语法");
  });
});
