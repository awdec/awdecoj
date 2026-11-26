import { expect, test } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

test("v1.0 training overview home and Ctrl+K command palette", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/problems");
  await expect(page).toHaveURL(/\/problems/);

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
  // The pulse is server-driven: 24 hourly bars must actually render.
  await expect(
    page.getByRole("img", { name: /近 24 小时共完成/ }),
  ).toBeVisible();
  await expect(page.locator('[role="img"] > div')).toHaveCount(24);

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
}) => {
  const username = process.env.OJ_TEST_STUDENT_USERNAME;
  const password = process.env.OJ_TEST_STUDENT_PASSWORD;
  test.skip(
    !username || !password,
    "set OJ_TEST_STUDENT_USERNAME/PASSWORD to run the role check",
  );

  await page.goto("/login");
  await page.getByLabel("用户名").fill(username!);
  await page.getByLabel("密码").fill(password!);
  await page
    .locator("#main-content")
    .getByRole("button", { name: "登录", exact: true })
    .click();
  await expect(page).toHaveURL(/\/problems/);

  await page.keyboard.press("Control+k");
  const list = page.getByRole("listbox", { name: "命令" });
  await expect(list.getByRole("option", { name: "题库" })).toBeVisible();
  await expect(list.getByRole("option", { name: "出题后台" })).toHaveCount(0);
  await expect(list.getByRole("option", { name: "队列监控" })).toHaveCount(0);
  await expect(list.getByRole("option", { name: "邀请码管理" })).toHaveCount(0);
});
