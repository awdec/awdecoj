import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { getAdminCookies, setJudgeModeOnProfile } from "./admin-session";

const here = __dirname;
const fixture = (name: string) =>
  readFileSync(resolve(here, "../judge-fixtures", name), "utf8");

let adminCookies: Awaited<ReturnType<typeof getAdminCookies>> = [];

test.beforeAll(async ({ browser }) => {
  adminCookies = await getAdminCookies(browser);
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

async function expectProductCopy(page: import("@playwright/test").Page) {
  await expect(page.locator("body")).not.toContainText(
    /API (正常|离线)|真实判题|[VD]\d+(?:\.\d+)? ·|go-judge|PostgreSQL|Judge Worker|CodeMirror 6|Markdown · KaTeX|入库|落库/,
  );
}

async function setEditorSource(
  page: import("@playwright/test").Page,
  source: string,
) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(source);
}

test("problem list, draft, real AC submission and session isolation", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/problems");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("题库");
  const cards = page.locator('a[href^="/problems/"]');
  const checkFit = async () => {
    await expect(page.locator("main ul[aria-busy=false]")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollHeight - window.innerHeight,
        ),
      )
      .toBeLessThanOrEqual(1);
  };
  await checkFit();
  await expect(page.getByText(/第\s*\d+\s*\/\s*\d+\s*页/)).toHaveCount(0);
  const size = await cards.count();
  expect(size).toBeGreaterThan(1);
  expect(size).toBeLessThan(8);
  await page.getByRole("button", { name: "第 2 页", exact: true }).click();
  await expect(cards.first()).toContainText(`P${1001 + size}`);
  await checkFit();
  await page.setViewportSize({ width: 1280, height: 960 });
  await expect.poll(() => cards.count()).toBeGreaterThan(size);
  await checkFit();
  await expect(
    page.getByText(`P${1001 + size}`, { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(cards.first()).toContainText(`P${1001 + size}`);
  await page.getByRole("button", { name: "第 1 页", exact: true }).click();
  await expect(cards).toHaveCount(size);
  await expect(cards.first()).toContainText("P1001");

  await cards.first().focus();
  await cards.first().hover();
  await expectProductCopy(page);
  const resources = await page.evaluate(() =>
    performance.getEntriesByType("resource").map((entry) => entry.name),
  );
  expect(resources.some((url) => url.includes("code-editor"))).toBe(false);
  expect(resources.some((url) => url.includes("python-language"))).toBe(false);
  expect(resources.some((url) => url.toLowerCase().includes("katex"))).toBe(
    false,
  );

  await page.getByLabel("搜索题目").fill("前缀和");
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(1);
  await expect(page.locator('a[href^="/problems/"]')).toContainText("P1005");

  await page.getByRole("button", { name: "清空搜索" }).click();
  await page.getByRole("button", { name: "困难2" }).click();
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(2);
  await page.getByRole("button", { name: "更多标签" }).click();
  const dialog = page.getByRole("dialog", { name: "全部标签" });
  await dialog.getByRole("searchbox").fill("bfs");
  const bfs = dialog.getByRole("button", { name: "BFS", exact: true });
  await expect(bfs).toHaveText(/BFS\s*\d+/);
  await bfs.click();
  await dialog.getByRole("searchbox").clear();
  const graph = dialog.getByRole("button", { name: "图论", exact: true });
  await graph.click();
  await expect(graph).toHaveAttribute("aria-pressed", "true");
  await expect(bfs).toHaveAttribute("aria-pressed", "true");
  await graph.click();
  await expect(graph).toHaveAttribute("aria-pressed", "false");
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "清除标签 BFS", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator('p[aria-live="polite"]')).toContainText(
    "2 个筛选条件",
  );
  await expect(page.locator('p[aria-live="polite"]')).toContainText(
    /已通过 \d+ 道题/,
  );
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(1);
  await expect(page.locator('a[href^="/problems/"]')).toContainText("P1008");

  await page.goto("/problems/a-plus-b");
  await expect(page.locator(".cm-editor")).toBeVisible();
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.getByText("返回题库", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^\d+ 个公开样例$/)).toHaveCount(0);
  await expect(
    page.getByLabel("题目信息").locator("[data-slot=badge]"),
  ).toHaveText(["P1001", "简单", "入门", "数学"]);

  await expectProductCopy(page);
  const editor = page.locator(".cm-content");
  const status = page.getByRole("group", { name: "编辑器状态" });
  const toggle = status.getByRole("button", { name: "关闭保存" });
  await expect(status).toContainText("草稿已保存");
  const layout = () =>
    status.evaluate((bar) => {
      const button = bar.querySelector("button")!;
      return [
        bar.getBoundingClientRect().height,
        button.offsetLeft,
        button.offsetTop,
      ];
    });
  await expect(toggle).toBeVisible();
  const before = await layout();
  await setEditorSource(page, "one\ntwo");
  await expect(status).toContainText("正在保存草稿");
  expect(await layout()).toEqual(before);
  await expect(status).toContainText("草稿已保存");
  expect(await layout()).toEqual(before);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Tab");
  await expect(editor).toBeFocused();
  await expect(editor.locator(".cm-line")).toHaveText([
    /^    one$/,
    /^    two$/,
  ]);
  await page.keyboard.press("Shift+Tab");
  await expect(editor.locator(".cm-line")).toHaveText([/^one$/, /^two$/]);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(editor).not.toBeFocused();

  const marker = "// e2e-d4-marker";
  await setEditorSource(page, `${fixture("ac.cpp")}\n${marker}\n`);
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem(
          "modern-oj:draft:v3:00000000-0000-0000-0000-000000000001:a-plus-b:cpp20",
        ),
      ),
    )
    .toContain("e2e-d4-marker");

  await page.reload();
  await expect(page.locator(".cm-content")).toContainText("e2e-d4-marker");
  await expect(page.getByRole("group", { name: "提交赛制" })).toHaveCount(0);

  await page.getByRole("button", { name: "提交代码" }).click();
  const icpcDialog = page.getByRole("dialog", { name: "提交判题结果" });
  await expect(icpcDialog).toBeVisible();
  await expect(icpcDialog).toContainText("AC", { timeout: 30_000 });
  await expect(icpcDialog).toContainText("已完成");
  await expect(icpcDialog).toContainText("ICPC");
  await expect(icpcDialog.getByText("通过测试点", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByText("6/6", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("测试点明细")).toHaveCount(0);

  await expectProductCopy(page);
  const detailHref = await page
    .getByRole("link", { name: "查看提交详情" })
    .getAttribute("href");
  expect(detailHref).toMatch(/^\/submissions\//);
  await page.getByRole("link", { name: "查看提交详情" }).click();
  await expect(page.getByRole("heading", { name: "提交详情" })).toBeVisible();
  await expect(page.locator("body")).toContainText("AC");
  await expect(page.getByLabel("测试点明细")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(
    new URL(page.url()).pathname.split("/").at(-1) ?? "",
  );
  await expect(page.getByText(/提交编号/)).toHaveCount(0);
  await expect(page.locator("body")).toContainText("e2e-d4-marker");

  await expectProductCopy(page);
  const absoluteDetailURL = new URL(detailHref ?? "", page.url()).toString();
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await otherPage.goto(absoluteDetailURL);
  await expect(otherPage).toHaveURL(/\/login\?redirect=/);
  await otherContext.close();
});

test("v0.2 python3 sample run, submission history, code restore and solved badge", async ({
  page,
  browser,
}) => {
  await page.goto("/problems");
  await setJudgeModeOnProfile(page, "ioi");
  await page.goto("/problems/a-plus-b");
  await expect(page.locator(".cm-editor")).toBeVisible();
  await expect(page.getByRole("group", { name: "提交赛制" })).toHaveCount(0);

  await page.getByRole("button", { name: "Python 3", exact: true }).click();
  const pyMarker = "# py3-v02-marker";
  await setEditorSource(page, `${fixture("ac.py")}\n${pyMarker}\n`);
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem(
          "modern-oj:draft:v3:00000000-0000-0000-0000-000000000001:a-plus-b:python3",
        ),
      ),
    )
    .toContain("py3-v02-marker");

  await page.getByRole("button", { name: "运行样例", exact: true }).click();
  const sampleDialog = page.getByRole("dialog", { name: "在线样例自测" });
  await expect(sampleDialog).toBeVisible();
  await expect(sampleDialog).toContainText("AC");
  await page.keyboard.press("Escape");
  await expect(sampleDialog).toHaveCount(0);

  await page.getByRole("button", { name: "提交代码" }).click();
  await expect(page.getByText("100 分", { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("6/6", { exact: true })).toBeVisible();
  await expect(page.getByLabel("测试点明细")).toContainText("#6");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "提交判题结果" })).toHaveCount(
    0,
  );

  await expect(page.getByText("已通过", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("已通过", { exact: true })).toBeVisible();

  // Mutate editor text, then restore code from in-problem history tab.
  await setEditorSource(page, "# overwritten-temp\n");
  await page.getByRole("tab", { name: "我的提交" }).click();
  await page.getByRole("button", { name: "回填到编辑器" }).first().click();
  await expect(page.locator(".cm-content")).toContainText("py3-v02-marker");

  // Global submissions page shows the record; problem list shows SOLVED badge.
  await page.goto("/submissions");
  await expect(page.getByRole("heading", { name: "提交记录" })).toBeVisible();
  await expect(page.locator("body")).toContainText("P1001");
  await expect(page.locator("body")).toContainText("Python 3");

  await page.goto("/problems");
  await expect(page.locator('a[href="/problems/a-plus-b"]')).toContainText(
    "已通过",
  );

  const isolatedContext = await browser.newContext();
  const isolatedPage = await isolatedContext.newPage();
  await isolatedPage.goto("/problems");
  await expect(isolatedPage).toHaveURL(/\/login\?redirect=/);
  await isolatedContext.close();
});

test("compile error shows a truncated compiler log", async ({ page }) => {
  await page.goto("/problems/a-plus-b");
  await expect(page.locator(".cm-editor")).toBeVisible();

  await setEditorSource(page, `#error ${"x".repeat(20_000)}\n`);
  await page.getByRole("button", { name: "提交代码" }).click();
  await expect(page.getByText("编译输出")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("body")).toContainText("CE");

  const compileLog = page.locator("pre").filter({ hasText: "... (truncated)" });
  await expect(compileLog).toBeVisible();
  const logText = (await compileLog.textContent()) ?? "";
  expect(logText).toContain("error:");
  expect(new TextEncoder().encode(logText).length).toBeLessThanOrEqual(
    16 * 1024,
  );
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("statement and editor switch via tabs", async ({ page }) => {
    await page.goto("/problems/array-sum");
    await expect(page.locator(".cm-editor")).toHaveCount(0);
    await page.getByRole("tab", { name: "代码与提交" }).click();
    await expect(page.locator(".cm-editor")).toBeVisible();
    await page.getByRole("tab", { name: "题面与样例" }).click();
    await expect(page.getByRole("heading", { name: "题面" })).toBeVisible();
  });
});
