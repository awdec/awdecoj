import { describe, expect, it } from "vitest";

import { filterCommandItems, type CommandItem } from "./command-palette-items";

const noop = () => {};
const items: CommandItem[] = [
  { id: "home", label: "训练总览", hint: "首页", keywords: "home 总览", group: "跳转", run: noop },
  {
    id: "ab",
    label: "A + B Problem",
    hint: "P1001",
    keywords: "P1001 入门",
    group: "题目",
    run: noop,
  },
  { id: "theme", label: "切换到暗色主题", keywords: "theme dark", group: "操作", run: noop },
];

describe("filterCommandItems", () => {
  it("returns everything for a blank query", () => {
    expect(filterCommandItems(items, "   ")).toEqual(items);
  });

  it("matches label, hint and keywords case-insensitively", () => {
    expect(filterCommandItems(items, "p1001").map((i) => i.id)).toEqual(["ab"]);
    expect(filterCommandItems(items, "DARK").map((i) => i.id)).toEqual(["theme"]);
    expect(filterCommandItems(items, "总览").map((i) => i.id)).toEqual(["home"]);
    expect(filterCommandItems(items, "入门").map((i) => i.id)).toEqual(["ab"]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterCommandItems(items, "图论")).toEqual([]);
  });
});
