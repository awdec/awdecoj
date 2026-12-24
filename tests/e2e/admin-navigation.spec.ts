import { expect, type Locator, test } from "@playwright/test";

import { getAdminCookies, registerProblemSetter } from "./admin-session";

async function backgroundLuminance(locator: Locator) {
  return locator.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is unavailable");
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
    return (0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)) / 255;
  });
}

async function expectSameWidth(trigger: Locator, menu: Locator) {
  const triggerBox = await trigger.boundingBox();
  const menuBox = await menu.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(menuBox).not.toBeNull();
  expect(Math.abs((menuBox?.width ?? 0) - (triggerBox?.width ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((menuBox?.x ?? 0) - (triggerBox?.x ?? 0))).toBeLessThanOrEqual(1);
}

async function expectNoHorizontalOverflow(menu: Locator) {
  const overflows = await menu.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
  expect(overflows).toBe(false);
}

const destinations = [
  ["出题后台", "/admin/problems"],
  ["重判中心", "/admin/rejudge"],
  ["队列监控", "/admin/system"],
  ["邀请码", "/admin/invitations"],
] as const;

test("admin username hover opens the management hub and admin nav keeps home", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/problems");

  const frontendNav = page.getByRole("navigation", { name: "主导航" });
  await expect(
    frontendNav.getByRole("link", { name: "首页", exact: true }),
  ).toBeVisible();
  await expect(
    frontendNav.getByRole("link", { name: "题库", exact: true }),
  ).toBeVisible();
  await expect(
    frontendNav.getByRole("link", { name: "提交记录", exact: true }),
  ).toBeVisible();
  for (const label of ["管理后台", ...destinations.map(([label]) => label)]) {
    await expect(
      frontendNav.getByRole("link", { name: label, exact: true }),
    ).toHaveCount(0);
  }

  const username = page.locator('header a[aria-controls="user-menu"]');
  const menu = page.getByRole("group", { name: "用户菜单" });
  const profileEntry = menu.getByRole("link", { name: "个人中心", exact: true });
  const adminEntry = menu.getByRole("link", { name: "管理后台", exact: true });
  await expect(username).toHaveAttribute("aria-expanded", "false");
  await username.hover();
  await expect(username).toHaveAttribute("aria-expanded", "true");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link")).toHaveText(["个人中心", "管理后台"]);
  await expect(profileEntry).toHaveAttribute("href", /^\/users\/.+/);
  await expect(adminEntry).toHaveAttribute("href", "/admin");
  await expectSameWidth(username, menu);
  await expectNoHorizontalOverflow(menu);
  await expect.poll(() => backgroundLuminance(menu)).toBeLessThan(0.35);
  await expect.poll(() => backgroundLuminance(username)).toBeLessThan(0.35);
  await page.mouse.move(0, 0);
  await expect(menu).toBeHidden();
  await expect(username).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "切换到亮色主题" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await username.hover();
  await expect(menu).toBeVisible();
  await expectSameWidth(username, menu);
  await expectNoHorizontalOverflow(menu);
  await expect.poll(() => backgroundLuminance(menu)).toBeGreaterThan(0.85);
  await expect.poll(() => backgroundLuminance(username)).toBeGreaterThan(0.8);
  await page.mouse.move(0, 0);
  await expect(menu).toBeHidden();

  await username.focus();
  await expect(username).toHaveAttribute("aria-expanded", "true");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(username).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Shift+Tab");
  await username.focus();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(profileEntry).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(adminEntry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(
    page.getByRole("heading", { name: "管理后台", exact: true }),
  ).toBeVisible();

  await username.hover();
  await expect(menu).toBeVisible();
  await profileEntry.click();
  await expect(page).toHaveURL(/\/users\/.+/);
  await expect(menu).toBeHidden();

  await page.goto("/admin");

  const main = page.getByRole("main");
  for (const [label, path] of destinations) {
    await expect(
      main.getByRole("link", { name: label, exact: true }),
    ).toHaveAttribute("href", path);
  }

  const adminNav = page.getByRole("navigation", { name: "主导航" });
  await expect(
    adminNav.getByRole("link", { name: "首页", exact: true }),
  ).toBeVisible();
  await expect(
    adminNav.getByRole("link", { name: "管理后台", exact: true }),
  ).toBeVisible();
  for (const [label] of destinations) {
    await expect(
      adminNav.getByRole("link", { name: label, exact: true }),
    ).toHaveCount(0);
  }
  await expect(
    adminNav.getByRole("link", { name: "题库", exact: true }),
  ).toHaveCount(0);
  await expect(
    adminNav.getByRole("link", { name: "提交记录", exact: true }),
  ).toHaveCount(0);

  await main.getByRole("link", { name: "出题后台", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/problems\/?$/);
  await expect(
    adminNav.getByRole("link", { name: "首页", exact: true }),
  ).toBeVisible();
  await expect(
    adminNav.getByRole("link", { name: "管理后台", exact: true }),
  ).toBeVisible();
  for (const [label] of destinations) {
    await expect(
      adminNav.getByRole("link", { name: label, exact: true }),
    ).toHaveCount(0);
  }
  await adminNav.getByRole("link", { name: "管理后台", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);

  await adminNav.getByRole("link", { name: "首页", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("command palette consolidates direct admin destinations into the hub", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/problems");
  const openPalette = page.getByRole("button", { name: "打开命令面板" });
  await expect(openPalette).toBeVisible();
  await openPalette.click();

  const list = page.getByRole("listbox", { name: "命令" });
  await expect(
    list.getByRole("option", { name: "管理后台", exact: true }),
  ).toBeVisible();
  for (const label of [
    "出题后台",
    "重判中心",
    "队列监控",
    "邀请码管理",
    "邀请码",
  ]) {
    await expect(
      list.getByRole("option", { name: label, exact: true }),
    ).toHaveCount(0);
  }

  await list.getByRole("option", { name: "管理后台", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(
    page.getByRole("heading", { name: "管理后台", exact: true }),
  ).toBeVisible();
});

test("problem setter sees only permitted hub and navigation destinations", async ({
  page,
  browser,
}) => {
  await registerProblemSetter(browser, page);
  const username = page.locator('header a[aria-controls="user-menu"]');
  const menu = page.getByRole("group", { name: "用户菜单" });
  await expect(username).toHaveAttribute("aria-expanded", "false");
  await username.hover();
  await expect(menu.getByRole("link")).toHaveText(["个人中心", "管理后台"]);
  await expectSameWidth(username, menu);
  const adminEntry = menu.getByRole("link", { name: "管理后台", exact: true });
  await adminEntry.click();
  await expect(page).toHaveURL(/\/admin\/?$/);

  const main = page.getByRole("main");
  for (const [label, path] of destinations.slice(0, 3)) {
    await expect(
      main.getByRole("link", { name: label, exact: true }),
    ).toHaveAttribute("href", path);
  }
  await expect(
    main.getByRole("link", { name: "邀请码", exact: true }),
  ).toHaveCount(0);

  const adminNav = page.getByRole("navigation", { name: "主导航" });
  await expect(
    adminNav.getByRole("link", { name: "首页", exact: true }),
  ).toBeVisible();
  await expect(
    adminNav.getByRole("link", { name: "管理后台", exact: true }),
  ).toBeVisible();
  for (const [label] of destinations) {
    await expect(
      adminNav.getByRole("link", { name: label, exact: true }),
    ).toHaveCount(0);
  }

  await page.goto("/admin/invitations");
  await expect(page.getByText("权限不足")).toBeVisible();
  await expect(
    adminNav.getByRole("link", { name: "首页", exact: true }),
  ).toBeVisible();
  await expect(
    adminNav.getByRole("link", { name: "管理后台", exact: true }),
  ).toBeVisible();
  for (const [label] of destinations) {
    await expect(
      adminNav.getByRole("link", { name: label, exact: true }),
    ).toHaveCount(0);
  }
});
