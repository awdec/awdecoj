import { expect, test } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

test.beforeEach(async ({ context, browser }) => {
  await context.addCookies(await getAdminCookies(browser));
});

test("problems list preserves page and filters across reload and updates results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/problems");
  const firstRowPage1 = await page
    .locator('a[href^="/problems/"]')
    .first()
    .getAttribute("href");
  await page.getByRole("button", { name: "第 2 页" }).click();
  await expect(page).toHaveURL(/\/problems\?page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect
    .poll(() =>
      page.locator('a[href^="/problems/"]').first().getAttribute("href"),
    )
    .not.toBe(firstRowPage1);

  await page.reload();
  await expect(page).toHaveURL(/\/problems\?page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect
    .poll(() =>
      page.locator('a[href^="/problems/"]').first().getAttribute("href"),
    )
    .not.toBe(firstRowPage1);

  await page
    .getByRole("group", { name: "按难度筛选" })
    .getByRole("button", { name: /简单/ })
    .click();
  await expect(page).toHaveURL(/\/problems\?difficulty=easy$/);
  await expect(
    page
      .getByRole("group", { name: "按难度筛选" })
      .getByRole("button", { name: /简单/ }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page).toHaveURL(/\/problems\?difficulty=easy$/);
  await expect(
    page
      .getByRole("group", { name: "按难度筛选" })
      .getByRole("button", { name: /简单/ }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "更多标签" }).click();
  const dialog = page.getByRole("dialog", { name: "全部标签" });
  await dialog.getByRole("button", { name: "数学", exact: true }).click();
  await dialog.getByRole("button", { name: "完成" }).click();
  await page.getByLabel("搜索题目").fill("P1001");
  await expect(page.locator('a[href^="/problems/"]')).toHaveCount(1);
  await expect(page.locator('a[href^="/problems/"]')).toContainText("P1001");

  let reloaded = false;
  await page.route("**/api/v1/problems?*", async (route) => {
    const url = new URL(route.request().url());
    if (!reloaded) {
      await route.continue();
      return;
    }
    expect(url.searchParams.get("difficulty")).toBe("easy");
    expect(url.searchParams.getAll("tag")).toEqual(["数学"]);
    expect(url.searchParams.get("q")).toBe("P1001");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: 1,
            code: "P1001",
            slug: "a-plus-b",
            title: "A + B Problem",
            difficulty: "easy",
            tags: ["入门", "数学"],
            timeLimitMs: 1000,
            memoryLimitMb: 256,
            sampleCount: 1,
            userStatus: "SOLVED",
          },
          {
            id: 9999,
            code: "P1001X",
            slug: "a-plus-b-extra",
            title: "A + B Extra",
            difficulty: "easy",
            tags: ["数学"],
            timeLimitMs: 1000,
            memoryLimitMb: 256,
            sampleCount: 1,
            userStatus: "UNTRIED",
          },
        ],
        page: 1,
        pageSize: Number(url.searchParams.get("pageSize") ?? "10"),
        total: 2,
        totalPages: 1,
        solvedCount: 1,
        tags: ["入门", "数学"],
        appliedTags: ["数学"],
        tagCounts: { 入门: 1, 数学: 2 },
        difficultyCounts: { easy: 2, medium: 0, hard: 0 },
      }),
    });
  });

  reloaded = true;
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await expect(page.getByLabel("搜索题目")).toHaveValue("P1001");
  await expect(
    page
      .getByRole("group", { name: "按难度筛选" })
      .getByRole("button", { name: /简单/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .getByRole("group", { name: "按标签筛选" })
      .getByRole("button", { name: "数学", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('p[aria-live="polite"]')).toContainText("共 2 道题");
  await expect(page.locator('p[aria-live="polite"]')).toContainText("已通过 1 道题");
  await expect(page.locator('p[aria-live="polite"]')).toContainText("3 个筛选条件");
  await expect(page.locator('a[href="/problems/a-plus-b-extra"]')).toBeVisible();
  await expect(page.locator('a[href="/problems/a-plus-b"]')).toContainText("已通过");

  reloaded = false;
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "题库" }).click();
  await expect(page).toHaveURL(/\/problems\/?$/);
  await expect(page.getByLabel("搜索题目")).toHaveValue("");
  await expect(
    page
      .getByRole("group", { name: "按难度筛选" })
      .getByRole("button", { name: /全部/ }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("problems list normalizes invalid filter search params and preserves filtered page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/problems?q=%20%20&difficulty=bad&tag=&page=0");
  await expect(page).toHaveURL(/\/problems\/?$/);

  await page
    .getByRole("group", { name: "按难度筛选" })
    .getByRole("button", { name: /简单/ })
    .click();
  await expect(page).toHaveURL(/\/problems\?difficulty=easy$/);
  await page.getByRole("button", { name: "第 2 页" }).click();
  await expect(page).toHaveURL(/\/problems\?difficulty=easy&page=2$/);

  await page.reload();
  await expect(page).toHaveURL(/\/problems\?difficulty=easy&page=2$/);
  await expect(
    page
      .getByRole("group", { name: "按难度筛选" })
      .getByRole("button", { name: /简单/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("submissions list preserves scope and page across reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/submissions");
  await page.getByRole("button", { name: "全部提交", exact: true }).click();
  await expect(page).toHaveURL(/\/submissions\?scope=all$/);
  await page.getByRole("button", { name: "第 2 页" }).click();
  await expect(page).toHaveURL(/\/submissions\?scope=all&page=2$/);
  await page.getByRole("button", { name: "第 3 页" }).click();
  await expect(page).toHaveURL(/\/submissions\?scope=all&page=3$/);
  await expect(page.getByRole("button", { name: "第 3 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.reload();
  await expect(page).toHaveURL(/\/submissions\?scope=all&page=3$/);
  await expect(page.getByRole("button", { name: "第 3 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("problem submission history preserves tab and page across reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/problems/a-plus-b");
  await page.getByRole("tab", { name: "我的提交", exact: true }).click();
  await expect(page).toHaveURL(/\/problems\/a-plus-b\?tab=history$/);
  await page.getByRole("button", { name: "第 2 页" }).click();
  await expect(page).toHaveURL(/\/problems\/a-plus-b\?tab=history&page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.reload();
  await expect(page).toHaveURL(/\/problems\/a-plus-b\?tab=history&page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("admin problems list preserves page across reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/admin/problems");
  await page.getByRole("button", { name: "第 2 页" }).click();
  await expect(page).toHaveURL(/\/admin\/problems\?page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.reload();
  await expect(page).toHaveURL(/\/admin\/problems\?page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("admin invitations keeps URL page on initial measure and reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  const initialReq = page.waitForRequest((req) => {
    const url = new URL(req.url());
    return (
      url.pathname === "/api/v1/admin/invitations" &&
      url.searchParams.get("page") === "2"
    );
  });
  await page.goto("/admin/invitations?page=2");
  await initialReq;
  await expect(page).toHaveURL(/\/admin\/invitations\?page=2$/);

  const reloadReq = page.waitForRequest((req) => {
    const url = new URL(req.url());
    return (
      url.pathname === "/api/v1/admin/invitations" &&
      url.searchParams.get("page") === "2"
    );
  });
  await page.reload();
  await reloadReq;
  await expect(page).toHaveURL(/\/admin\/invitations\?page=2$/);
});

test("admin rejudge keeps URL page across reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/api/v1/admin/rejudge-batches?*", async (route) => {
    const url = new URL(route.request().url());
    const requestedPage = Number(url.searchParams.get("page") ?? "1");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "00000000-0000-0000-0000-000000000001",
            problemId: 1,
            problemCode: "P1001",
            problemTitle: "A + B Problem",
            status: "FINISHED",
            totalCount: 10,
            completedCount: 10,
            createdAt: "2026-12-24T12:00:00Z",
          },
        ],
        page: requestedPage,
        pageSize: 15,
        total: 30,
        totalPages: 2,
      }),
    });
  });
  const initialReq = page.waitForRequest((req) => {
    const url = new URL(req.url());
    return (
      url.pathname === "/api/v1/admin/rejudge-batches" &&
      url.searchParams.get("page") === "2"
    );
  });
  await page.goto("/admin/rejudge?page=2");
  await initialReq;
  await expect(page).toHaveURL(/\/admin\/rejudge\?page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const reloadReq = page.waitForRequest((req) => {
    const url = new URL(req.url());
    return (
      url.pathname === "/api/v1/admin/rejudge-batches" &&
      url.searchParams.get("page") === "2"
    );
  });
  await page.reload();
  await reloadReq;
  await expect(page).toHaveURL(/\/admin\/rejudge\?page=2$/);
  await expect(page.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
