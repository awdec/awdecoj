import { expect, test, type Locator, type Page } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

let adminCookies: Awaited<ReturnType<typeof getAdminCookies>> = [];

test.beforeAll(async ({ browser }) => {
  adminCookies = await getAdminCookies(browser);
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

const editorSection = (page: Page) =>
  page.locator('section[aria-label="代码与提交"]');
const statementSection = (page: Page) =>
  page.locator('section[aria-label="题面"]');
const splitSeparator = (page: Page) =>
  page.getByRole("separator", { name: /调整左右分栏宽度/ });

async function box(locator: Locator) {
  const value = await locator.boundingBox();
  if (!value) {
    throw new Error("element bounding box unavailable");
  }
  return value;
}

function expectBoxUnchanged(
  actual: Awaited<ReturnType<typeof box>>,
  expected: Awaited<ReturnType<typeof box>>,
) {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(actual[key] - expected[key])).toBeLessThanOrEqual(2);
  }
}

test("desktop: divider, limits and editor stay fixed from workspace top while statement scrolls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/problems/array-sum");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const editor = editorSection(page);
  const statement = statementSection(page);
  const separator = splitSeparator(page);
  const limits = page.getByRole("group", { name: "时空限制" });
  await expect(editor).toBeVisible();
  await expect(statement).toBeVisible();
  await expect(separator).toBeVisible();
  await expect(limits).toBeVisible();
  await expect(limits).toContainText("时间限制");
  await expect(limits).toContainText("内存限制");
  await expect(page.locator(".cm-editor")).toBeVisible();

  const statementCard = statement.locator('[data-slot="card"]').first();
  const initial = {
    editor: await box(editor),
    separator: await box(separator),
    limits: await box(limits),
    cardY: (await box(statementCard)).y,
  };

  // 时空限制与分隔条从同一顶部开始，编辑器位于其下方的同一右栏，并共同到底部。
  expect(Math.abs(initial.limits.y - initial.separator.y)).toBeLessThanOrEqual(
    2,
  );
  expect(Math.abs(initial.editor.x - initial.limits.x)).toBeLessThanOrEqual(2);
  expect(initial.editor.y).toBeGreaterThan(initial.limits.y);
  expect(
    Math.abs(
      initial.editor.y +
        initial.editor.height -
        (initial.separator.y + initial.separator.height),
    ),
  ).toBeLessThanOrEqual(2);
  expect(initial.separator.y).toBeGreaterThanOrEqual(64);

  // 桌面工作区占满页头以下区域，整页不再滚动，只有左栏内容滚动。
  const pageScrollRange = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(pageScrollRange).toBeLessThanOrEqual(1);
  await expect
    .poll(() => statement.evaluate((el) => getComputedStyle(el).overflowY))
    .toBe("auto");
  await expect
    .poll(() => editor.evaluate((el) => getComputedStyle(el).position))
    .toBe("static");

  const leftScrollRange = await statement.evaluate(
    (el) => el.scrollHeight - el.clientHeight,
  );
  expect(leftScrollRange).toBeGreaterThan(300);
  const targets = [120, Math.min(360, leftScrollRange)];

  for (const target of targets) {
    await statement.evaluate((el, y) => {
      el.scrollTop = y;
    }, target);
    await expect
      .poll(() => statement.evaluate((el) => Math.round(el.scrollTop)))
      .toBe(target);

    expectBoxUnchanged(await box(editor), initial.editor);
    expectBoxUnchanged(await box(separator), initial.separator);
    expectBoxUnchanged(await box(limits), initial.limits);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    const submitBox = await box(page.getByRole("button", { name: "提交代码" }));
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    expect(submitBox.y).toBeGreaterThanOrEqual(0);
    expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(
      viewport!.height,
    );
  }

  const finalCardY = (await box(statementCard)).y;
  expect(finalCardY).toBeLessThan(initial.cardY - 100);
});

test("desktop: split resize changes width without moving fixed vertical geometry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/problems/array-sum");
  await expect(page.locator(".cm-editor")).toBeVisible();

  const editor = editorSection(page);
  const separator = splitSeparator(page);
  await separator.focus();
  await page.keyboard.press("Home");
  await expect(separator).toHaveAttribute("aria-valuenow", "50");

  const initialEditor = await box(editor);
  const initialSeparator = await box(separator);
  await page.keyboard.press("ArrowRight");
  await expect(separator).toHaveAttribute("aria-valuenow", "52");

  const resizedEditor = await box(editor);
  const resizedSeparator = await box(separator);
  expect(resizedEditor.x).toBeGreaterThan(initialEditor.x + 2);
  expect(Math.abs(resizedEditor.y - initialEditor.y)).toBeLessThanOrEqual(2);
  expect(
    Math.abs(resizedEditor.height - initialEditor.height),
  ).toBeLessThanOrEqual(2);
  expect(Math.abs(resizedSeparator.y - initialSeparator.y)).toBeLessThanOrEqual(
    2,
  );
  expect(
    Math.abs(resizedSeparator.height - initialSeparator.height),
  ).toBeLessThanOrEqual(2);

  await page.keyboard.press("Home");
  await expect(separator).toHaveAttribute("aria-valuenow", "50");
  expectBoxUnchanged(await box(editor), initialEditor);
});

test("desktop: keeps original default proportions, persists right-edge drag and resets both handles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/problems/array-sum");
  await expect(page.locator(".cm-editor")).toBeVisible();

  const workspace = page.locator(".problem-workspace");
  const editor = editorSection(page);
  const statement = statementSection(page);
  const middleHandle = splitSeparator(page);
  const rightHandle = page.getByRole("separator", {
    name: /调整编辑器右侧宽度/,
  });
  const resetLayoutBtn = page.getByRole("button", { name: "恢复默认布局" });
  const templateBtn = page.getByRole("button", { name: "代码模板" });

  // 恢复默认布局按钮位于「自定义代码模板」左侧，默认布局时禁用。
  const resetBtnBox = await box(resetLayoutBtn);
  const templateBtnBox = await box(templateBtn);
  expect(resetBtnBox.x + resetBtnBox.width).toBeLessThanOrEqual(
    templateBtnBox.x + 1,
  );
  await expect(resetLayoutBtn).toBeDisabled();

  // 默认按 72% 视口宽度居中（下限 1104px），1920px 下约 1382px（单侧留白约 14%）。
  const initialWorkspace = await box(workspace);
  const initialStatement = await box(statement);
  const initialEditor = await box(editor);
  expect(
    Math.abs(initialWorkspace.width - Math.round(1920 * 0.72)),
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(initialStatement.width - initialEditor.width),
  ).toBeLessThanOrEqual(2);
  expect(Math.abs(initialStatement.x - 1920 * 0.14)).toBeLessThanOrEqual(2);

  // 同时调整中间拉条和编辑器右侧宽度。
  await middleHandle.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(middleHandle).toHaveAttribute("aria-valuenow", "48");
  const afterMiddleEditor = await box(editor);
  const afterMiddleStatement = await box(statement);

  const handleBox = await box(rightHandle);
  await page.mouse.move(
    handleBox.x + handleBox.width / 2,
    handleBox.y + handleBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    handleBox.x + handleBox.width / 2 + 80,
    handleBox.y + handleBox.height / 2,
    { steps: 4 },
  );
  await page.mouse.up();

  const widenedEditor = await box(editor);
  const widenedStatement = await box(statement);
  expect(widenedEditor.width).toBeGreaterThan(afterMiddleEditor.width + 60);
  expect(
    Math.abs(widenedStatement.width - afterMiddleStatement.width),
  ).toBeLessThanOrEqual(2);
  expect(Math.abs(widenedStatement.x - initialStatement.x)).toBeLessThanOrEqual(
    2,
  );
  await expect(resetLayoutBtn).toBeEnabled();

  // 继续大幅向右拖过屏幕右边缘时，编辑器停在右边界，左侧题目卡片不向左平移。
  const widenedHandle = await box(rightHandle);
  await page.mouse.move(
    widenedHandle.x + widenedHandle.width / 2,
    widenedHandle.y + widenedHandle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(1918, widenedHandle.y + widenedHandle.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
  const maxEditor = await box(editor);
  const maxStatement = await box(statement);
  expect(Math.abs(maxStatement.x - initialStatement.x)).toBeLessThanOrEqual(2);
  expect(
    Math.abs(maxStatement.width - afterMiddleStatement.width),
  ).toBeLessThanOrEqual(2);
  expect(maxEditor.x + maxEditor.width).toBeLessThanOrEqual(1897);

  // 刷新后右侧拖拽宽度持久维持。
  await page.reload();
  await expect(page.locator(".cm-editor")).toBeVisible();
  expect(
    Math.abs((await box(editor)).width - maxEditor.width),
  ).toBeLessThanOrEqual(2);
  await expect(resetLayoutBtn).toBeEnabled();

  // 点击恢复默认布局后，中间拉条与右侧宽度同时恢复默认。
  await resetLayoutBtn.click();
  await expect(middleHandle).toHaveAttribute("aria-valuenow", "50");
  await expect(resetLayoutBtn).toBeDisabled();
  expectBoxUnchanged(await box(workspace), initialWorkspace);
  expectBoxUnchanged(await box(statement), initialStatement);
  expectBoxUnchanged(await box(editor), initialEditor);
});

test("desktop short viewport: right-column fallback keeps limits visible and submit reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/problems/array-sum");
  await expect(page.locator(".cm-editor")).toBeVisible();

  const editor = editorSection(page);
  const limits = page.getByRole("group", { name: "时空限制" });
  const initialLimits = await box(limits);
  const scrollRange = await editor.evaluate(
    (el) => el.scrollHeight - el.clientHeight,
  );
  expect(scrollRange).toBeGreaterThan(0);

  await editor.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect
    .poll(() => editor.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);

  // 极矮视口只允许编辑器区域内部滚动，时空限制所在首行完全不动。
  expectBoxUnchanged(await box(limits), initialLimits);
  const submit = page.getByRole("button", { name: "提交代码" });
  await submit.scrollIntoViewIfNeeded();
  const submitBox = await box(submit);
  expect(submitBox.y).toBeGreaterThanOrEqual(0);
  expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(420);
  expectBoxUnchanged(await box(limits), initialLimits);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("mobile: editor and limits keep their original normal-flow tab layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/problems/array-sum");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.getByRole("tab", { name: /代码与提交/ }).click();
  const editor = editorSection(page);
  await expect(editor).toBeVisible();
  await expect
    .poll(() => editor.evaluate((el) => getComputedStyle(el).position))
    .toBe("static");

  const limits = page.getByRole("group", { name: "时空限制" });
  await expect(limits).toBeVisible();
  expect(
    await limits.evaluate(
      (el) => el.closest('section[aria-label="代码与提交"]') === null,
    ),
  ).toBe(true);
});
