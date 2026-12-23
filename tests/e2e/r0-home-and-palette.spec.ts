import { expect, test } from "@playwright/test";

import {
  getAdminCookies,
  registerRegularUser,
  submitAuthForm,
} from "./admin-session";

test("v1.0 training overview home and Ctrl+K command palette", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/problems");
  await expect(page).toHaveURL(/\/problems/);

  const brandLogo = page
    .getByRole("link", { name: "Modern OJ", exact: true })
    .locator("img");
  await expect(brandLogo).toBeVisible();
  await expect(brandLogo).toHaveJSProperty("complete", true);
  await expect
    .poll(() => brandLogo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  // The brand link and the "首页" nav item both lead to the training overview instead of a redirect.
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("link", { name: "首页" })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("，");
  await expect(
    page.getByRole("heading", { name: "继续未完草稿" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "全站判题脉搏" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "推荐题单" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "近期提交" })).toBeVisible();
  const topCards = page.locator("main [data-slot=card]");
  const drafts = await topCards.nth(0).boundingBox();
  const pulse = await topCards.nth(1).boundingBox();
  expect(drafts?.width).toBeCloseTo(pulse!.width, 0);
  const chart = page.getByRole("img", { name: /近 24 小时共完成/ });
  await expect(chart).toBeVisible();
  await expect(page.getByText("通过率", { exact: true })).toBeVisible();
  const hour = page.getByRole("slider", { name: "按小时查看判题数据" });
  await expect(hour).toHaveAttribute("max", "23");
  await hour.press("Home");
  await expect(hour).toHaveValue("0");
  await expect(page.getByRole("tooltip")).toContainText("通过");
  await hour.press("End");
  await expect(hour).toHaveValue("23");
  await hour.press("Escape");
  await expect(page.getByRole("tooltip")).toBeHidden();

  // Ctrl+K opens the palette; typing a page name filters down to the page entry and Enter navigates.
  await page.keyboard.press("Control+k");
  const combobox = page.getByRole("combobox", { name: "搜索题目、页面或操作" });
  await expect(combobox).toBeFocused();
  await combobox.fill("提交记录");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/submissions/);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Searching a seeded problem by code jumps straight to the solving page.
  await page.keyboard.press("Control+k");
  await page
    .getByRole("combobox", { name: "搜索题目、页面或操作" })
    .fill("P1001");
  const option = page.getByRole("option", { name: /A \+ B Problem/ });
  await expect(option).toBeVisible();
  await option.click();
  await expect(page).toHaveURL(/\/problems\/a-plus-b/);

  // The palette can switch the theme; the toggle button label flips accordingly.
  await page.keyboard.press("Control+k");
  await page
    .getByRole("combobox", { name: "搜索题目、页面或操作" })
    .fill("主题");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /切换到(亮|暗)色主题/ }),
  ).toBeVisible();
});

test("v1.0 command palette hides admin destinations from regular users", async ({
  page,
  browser,
}) => {
  const username = process.env.OJ_TEST_STUDENT_USERNAME;
  const password = process.env.OJ_TEST_STUDENT_PASSWORD;
  if (username && password) {
    await page.goto("/login");
    await page.getByLabel("用户名").fill(username);
    await page.getByLabel("密码").fill(password);
    await submitAuthForm(page, "login");
    await expect(page).toHaveURL(/\/problems/);
  } else {
    await registerRegularUser(browser, page, "r0");
  }

  await page.keyboard.press("Control+k");
  const list = page.getByRole("listbox", { name: "命令" });
  await expect(list.getByRole("option", { name: "题库" })).toBeVisible();
  await expect(list.getByRole("option", { name: "出题后台" })).toHaveCount(0);
  await expect(list.getByRole("option", { name: "重判中心" })).toHaveCount(0);
  await expect(list.getByRole("option", { name: "队列监控" })).toHaveCount(0);
  await expect(list.getByRole("option", { name: "邀请码管理" })).toHaveCount(0);
});
