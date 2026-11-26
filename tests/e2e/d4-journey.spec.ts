import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "@playwright/test";

const here = __dirname;
const fixture = (name: string) =>
  readFileSync(resolve(here, "../judge-fixtures", name), "utf8");

const testUsername = process.env.OJ_TEST_USERNAME ?? "admin";
const testPassword = process.env.OJ_TEST_PASSWORD ?? "admin_dev_password";

let adminCookies: Awaited<
  ReturnType<import("@playwright/test").BrowserContext["cookies"]>
> = [];

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("用户名").fill(testUsername);
  await page.getByLabel("密码").fill(testPassword);
  await page
    .locator("#main-content")
    .getByRole("button", { name: "登录", exact: true })
    .click();
  await expect(page).toHaveURL(/\/problems/);
  adminCookies = await context.cookies();
  await context.close();
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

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
  await page.goto("/problems");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "选择一道题",
  );
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(6);

  await page.getByRole("button", { name: "第 2 页", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "第 2 页", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(2);
  await expect(page.locator('a[href^="/problems/"]')).toContainText([
    "P1007",
    "P1008",
  ]);
  await page.getByRole("button", { name: "第 1 页", exact: true }).click();
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(6);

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
  await page.getByRole("button", { name: "BFS", exact: true }).click();
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(1);
  await expect(page.locator('a[href^="/problems/"]')).toContainText("P1008");

  await page.goto("/problems/a-plus-b");
  await expect(page.locator(".cm-editor")).toBeVisible();
  await expect(page.locator(".katex").first()).toBeVisible();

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

  await page.getByRole("button", { name: "提交代码" }).click();
  await expect(
    page.getByRole("dialog", { name: "提交判题结果" }),
  ).toBeVisible();
  await expect(page.getByText("6/6", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator("body")).toContainText("AC");
  await expect(page.locator("body")).toContainText("已完成");
  await expect(page.getByLabel("测试点明细")).toBeVisible();

  const detailHref = await page
    .getByRole("link", { name: "查看提交详情" })
    .getAttribute("href");
  expect(detailHref).toMatch(/^\/submissions\//);
  await page.getByRole("link", { name: "查看提交详情" }).click();
  await expect(page.getByRole("heading", { name: "提交详情" })).toBeVisible();
  await expect(page.locator("body")).toContainText("AC");
  await expect(page.locator("body")).toContainText("e2e-d4-marker");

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
  await page.goto("/problems/a-plus-b");
  await expect(page.locator(".cm-editor")).toBeVisible();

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
  await expect(page.getByText("6/6", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByLabel("测试点明细")).toContainText("#6");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "提交判题结果" })).toHaveCount(
    0,
  );

  // Mutate editor text, then restore code from in-problem history tab.
  await setEditorSource(page, "# overwritten-temp\n");
  await page.getByRole("button", { name: "我的提交" }).click();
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
