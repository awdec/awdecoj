import { expect, test } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

test.beforeEach(async ({ context, browser }) => {
  await context.addCookies(await getAdminCookies(browser));
});

test("problems list preserves page across reload and resets on filter", async ({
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
  await expect(page).toHaveURL(/\/problems\/?$/);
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
