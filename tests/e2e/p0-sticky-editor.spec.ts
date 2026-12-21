import { expect, test, type Page } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

let adminCookies: Awaited<ReturnType<typeof getAdminCookies>> = [];

test.beforeAll(async ({ browser }) => {
  adminCookies = await getAdminCookies(browser);
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

const editorSection = (page: Page) => page.locator('section[aria-label="代码与提交"]');
const statementSection = (page: Page) => page.locator('section[aria-label="题面"]');

// 吸附顶偏移与 lg:top-20（5rem = 80px）一致；页头高 64px，留出 16px 间距。
const STICKY_TOP = 80;

test("desktop: editor column sticks below the header while the statement scrolls", async ({
  page,
}) => {
  // 矮视口同时覆盖编辑器高度自适应（clamp），保证吸附时提交按钮仍在视口内。
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/problems/array-sum");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const editor = editorSection(page);
  const statement = statementSection(page);
  await expect(editor).toBeVisible();
  await expect(statement).toBeVisible();

  await expect
    .poll(() => editor.evaluate((el) => getComputedStyle(el).position))
    .toBe("sticky");
  await expect
    .poll(() => statement.evaluate((el) => getComputedStyle(el).position))
    .toBe("static");

  // 根据实际几何自适应取样点：吸附区间 [stickFrom, stickUntil] 内取两点，
  // 避免依赖种子题面长度或页头高度的硬编码像素。
  const geo = await page.evaluate((stickyTop) => {
    const editor = document.querySelector('section[aria-label="代码与提交"]');
    const statement = document.querySelector('section[aria-label="题面"]');
    if (!editor || !statement) {
      throw new Error("problem workspace sections not found");
    }
    const editorRect = editor.getBoundingClientRect();
    const statementRect = statement.getBoundingClientRect();
    const scrollY = window.scrollY;
    return {
      maxScroll: document.documentElement.scrollHeight - window.innerHeight,
      editorDocTop: editorRect.top + scrollY,
      editorHeight: editorRect.height,
      rowBottomDoc: Math.max(editorRect.bottom, statementRect.bottom) + scrollY,
      stickyTop,
    };
  }, STICKY_TOP);

  const stickFrom = geo.editorDocTop - STICKY_TOP;
  const stickUntil = geo.rowBottomDoc - STICKY_TOP - geo.editorHeight;
  expect(geo.maxScroll).toBeGreaterThan(400);
  expect(stickUntil - stickFrom).toBeGreaterThan(250);

  const stop1 = Math.ceil(stickFrom + 40);
  const stop2 = Math.floor(Math.min(stickUntil - 40, stop1 + 220));

  const sample = async (target: number) => {
    await page.evaluate(
      (y) => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior }),
      target,
    );
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(target);
    const editorBox = await editor.boundingBox();
    const statementBox = await statement.boundingBox();
    if (!editorBox || !statementBox) {
      throw new Error("section bounding box unavailable");
    }
    return { editorY: editorBox.y, statementY: statementBox.y };
  };

  const first = await sample(stop1);
  const second = await sample(stop2);

  // 两次滚动后编辑器列都吸附在页头下方，位置不变。
  expect(Math.abs(first.editorY - STICKY_TOP)).toBeLessThanOrEqual(2);
  expect(Math.abs(second.editorY - STICKY_TOP)).toBeLessThanOrEqual(2);
  // 题面列随页面正常上移。
  expect(second.statementY).toBeLessThan(first.statementY - 100);

  // 吸附状态下底部操作栏（提交按钮）完整位于视口内。
  const submit = page.getByRole("button", { name: "提交代码" });
  const submitBox = await submit.boundingBox();
  const viewport = page.viewportSize();
  if (!submitBox || !viewport) {
    throw new Error("submit button bounding box unavailable");
  }
  expect(submitBox.y).toBeGreaterThanOrEqual(0);
  expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(viewport.height);
});

test("mobile: editor column keeps normal flow inside the code tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/problems/array-sum");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.getByRole("tab", { name: /代码与提交/ }).click();
  const editor = editorSection(page);
  await expect(editor).toBeVisible();
  await expect
    .poll(() => editor.evaluate((el) => getComputedStyle(el).position))
    .toBe("static");
});
