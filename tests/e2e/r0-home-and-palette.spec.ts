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
  const header = page.locator("main section").first();
  const date = header.locator("p").first();
  const heading = header.getByRole("heading", { level: 1 });
  await expect(heading).toContainText("，");
  await expect(date).toBeVisible();
  for (const label of ["已解决", "尝试过", "提交", "通过"]) {
    await expect(header.getByText(label, { exact: true })).toHaveCount(0);
  }
  const expectLeftAlignedHeader = async () => {
    const headerBox = await header.boundingBox();
    const dateBox = await date.boundingBox();
    const headingBox = await heading.boundingBox();
    if (!headerBox || !dateBox || !headingBox) {
      throw new Error("home header layout is not visible");
    }
    const headerStyle = await header.evaluate((element) => {
      const style = getComputedStyle(element);
      return { direction: style.flexDirection, justify: style.justifyContent };
    });
    expect(headerStyle.direction).toBe("row");
    expect(["flex-start", "flow-start"]).toContain(headerStyle.justify);
    await expect(heading).toHaveCSS("text-align", "left");
    expect(dateBox.x).toBeLessThan(headingBox.x);
    expect(
      Math.abs(
        dateBox.y + dateBox.height / 2 - (headingBox.y + headingBox.height / 2),
      ),
    ).toBeLessThanOrEqual(1);
    expect(Math.abs(dateBox.x - headerBox.x)).toBeLessThanOrEqual(1);
    const gap = headingBox.x - (dateBox.x + dateBox.width);
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThanOrEqual(16);
    expect(headingBox.x + headingBox.width).toBeLessThanOrEqual(
      headerBox.x + headerBox.width + 1,
    );
  };
  await expectLeftAlignedHeader();
  await expect(page.getByRole("heading", { name: "继续未完草稿" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: "全站判题脉搏" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "每日打卡" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "推荐题单" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "近期提交" })).toBeVisible();
  const topCards = page.locator("main [data-slot=card]");
  await expect(
    topCards.nth(0).getByRole("heading", { name: "全站判题脉搏" }),
  ).toBeVisible();
  await expect(
    topCards.nth(1).getByRole("heading", { name: "每日打卡" }),
  ).toBeVisible();
  const pulse = await topCards.nth(0).boundingBox();
  const checkIn = await topCards.nth(1).boundingBox();
  expect(pulse).not.toBeNull();
  expect(checkIn).not.toBeNull();
  expect(pulse!.width).toBeCloseTo(checkIn!.width, 0);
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

  const desktopViewport = page.viewportSize();
  if (!desktopViewport) throw new Error("expected a desktop viewport");
  await page.setViewportSize({ width: 375, height: 667 });
  await expectLeftAlignedHeader();
  expect(
    await page.evaluate(() => {
      const nav = document.querySelector("header nav");
      return nav ? nav.scrollWidth <= nav.clientWidth + 1 : false;
    }),
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectLeftAlignedHeader();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const mobilePulse = await topCards.nth(0).boundingBox();
  const mobileCheckIn = await topCards.nth(1).boundingBox();
  expect(mobilePulse).not.toBeNull();
  expect(mobileCheckIn).not.toBeNull();
  expect(mobileCheckIn!.y).toBeGreaterThan(mobilePulse!.y);
  expect(mobilePulse!.width).toBeCloseTo(mobileCheckIn!.width, 0);
  await page.setViewportSize(desktopViewport);

  // Ctrl+K opens the palette; typing a page name filters down to the page entry and Enter navigates.
  await page.keyboard.press("Control+k");
  const paletteDialog = page.getByRole("dialog");
  const combobox = paletteDialog.getByRole("combobox", {
    name: "搜索题目、页面或操作",
  });
  await expect(combobox).toBeFocused();
  const closeButton = paletteDialog.getByRole("button", { name: "关闭" });
  const escHint = paletteDialog.locator("kbd", { hasText: "Esc" });
  const desktopCloseBox = await closeButton.boundingBox();
  const desktopEscBox = await escHint.boundingBox();
  expect(desktopCloseBox).not.toBeNull();
  expect(desktopEscBox).not.toBeNull();
  // Reserve space for the dialog's absolute close button so Esc never overlaps it.
  expect(
    desktopCloseBox!.x - (desktopEscBox!.x + desktopEscBox!.width),
  ).toBeGreaterThanOrEqual(4);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCloseBox = await closeButton.boundingBox();
  const mobileInputBox = await combobox.boundingBox();
  expect(mobileCloseBox).not.toBeNull();
  expect(mobileInputBox).not.toBeNull();
  expect(
    mobileCloseBox!.x - (mobileInputBox!.x + mobileInputBox!.width),
  ).toBeGreaterThanOrEqual(4);
  await page.setViewportSize(desktopViewport);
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

test("daily check-in keeps one persisted draw per browser-local day", async ({
  page,
  browser,
}) => {
  type CheckInPayload = {
    totalDays: number;
    streakDays: number;
    today: {
      fortune: string;
      quote: { content: string; source: string };
    } | null;
  };

  await registerRegularUser(browser, page, "r0");
  await page.goto("/");
  const card = page.locator("main [data-slot=card]").filter({
    has: page.getByRole("heading", { name: "每日打卡", exact: true }),
  });
  const total = card.getByText("总打卡天数", { exact: true }).locator("..");
  const streak = card.getByText("连续打卡天数", { exact: true }).locator("..");
  await expect(total).toContainText("0");
  await expect(streak).toContainText("0");

  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/api/v1/me/check-in",
    ),
    card.getByRole("button", { name: "立即打卡", exact: true }).click(),
  ]);
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as CheckInPayload;
  expect(payload.totalDays).toBe(1);
  expect(payload.streakDays).toBe(1);
  if (!payload.today)
    throw new Error("first check-in returned no daily record");
  expect(["凶", "大凶", "吉", "大吉"]).toContain(payload.today.fortune);
  expect(payload.today.quote.content.length).toBeGreaterThan(0);
  expect(payload.today.quote.source.length).toBeGreaterThan(0);

  await expect(card.getByRole("button", { name: "今日已打卡" })).toBeDisabled();
  const fortuneBadge = card.getByTestId("daily-check-in-fortune");
  await expect(fortuneBadge).toContainText(payload.today.fortune);
  await expect(fortuneBadge).toHaveCSS("font-size", "48px");
  await expect(fortuneBadge).toHaveCSS("letter-spacing", "2.4px");
  expect(
    await fortuneBadge.evaluate(
      (element) => getComputedStyle(element).fontFamily,
    ),
  ).toContain("STKaiti");
  await expect(card.getByLabel("今日语录")).toContainText(
    payload.today.quote.content,
  );
  await expect(card.getByLabel("今日语录")).toContainText(
    payload.today.quote.source,
  );
  await expect(total).toContainText("1");
  await expect(streak).toContainText("1");
  const fortuneBefore = (
    await card.getByTestId("daily-check-in-fortune").textContent()
  )?.trim();
  const quoteBefore = (await card.getByLabel("今日语录").textContent())?.trim();
  if (!fortuneBefore || !quoteBefore)
    throw new Error("daily result is not visible");

  await page.reload();
  await expect(card.getByRole("button", { name: "今日已打卡" })).toBeDisabled();
  await expect(card.getByTestId("daily-check-in-fortune")).toHaveText(
    fortuneBefore,
  );
  await expect(card.getByLabel("今日语录")).toHaveText(quoteBefore);
  await expect(total).toContainText("1");
  await expect(streak).toContainText("1");

  const timeZone = await page.evaluate(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );
  const repeatResponse = await page.request.post("/api/v1/me/check-in", {
    data: { timeZone },
  });
  expect(repeatResponse.ok()).toBeTruthy();
  const repeated = (await repeatResponse.json()) as CheckInPayload;
  expect(repeated.totalDays).toBe(1);
  expect(repeated.streakDays).toBe(1);
  expect(repeated.today).toEqual(payload.today);
});

test("regular users cannot see or open admin navigation", async ({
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
  await expect(
    list.getByRole("option", { name: "管理后台", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  const profileLink = page.locator('header a[aria-controls="user-menu"]');
  const userMenu = page.getByRole("group", { name: "用户菜单" });
  await expect(profileLink).toHaveAttribute("aria-expanded", "false");
  await profileLink.hover();
  await expect(profileLink).toHaveAttribute("aria-expanded", "true");
  await expect(userMenu).toBeVisible();
  const menuLinks = userMenu.getByRole("link");
  await expect(menuLinks).toHaveCount(1);
  await expect(menuLinks.first()).toHaveText("个人中心");
  await expect(
    userMenu.getByRole("link", { name: "管理后台", exact: true }),
  ).toHaveCount(0);
  const triggerBox = await profileLink.boundingBox();
  const menuBox = await userMenu.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(menuBox).not.toBeNull();
  expect(
    Math.abs((menuBox?.width ?? 0) - (triggerBox?.width ?? 0)),
  ).toBeLessThanOrEqual(1);
  await page.mouse.move(0, 0);
  await expect(userMenu).toBeHidden();
  await page.goto("/admin");
  await expect(page.getByText("权限不足")).toBeVisible();
  const adminAreaNav = page.getByRole("navigation", { name: "主导航" });
  await expect(
    adminAreaNav.getByRole("link", { name: "首页", exact: true }),
  ).toBeVisible();
  for (const label of [
    "题库",
    "提交记录",
    "管理后台",
    "出题后台",
    "重判中心",
    "队列监控",
    "邀请码",
  ]) {
    await expect(
      adminAreaNav.getByRole("link", { name: label, exact: true }),
    ).toHaveCount(0);
  }
});
