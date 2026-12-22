import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

let adminCookies: Awaited<ReturnType<typeof getAdminCookies>> = [];

test.beforeAll(async ({ browser }) => {
  adminCookies = await getAdminCookies(browser);
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

test("submission fields align across rows, scroll on mobile and open details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const problemResponse = await page.request.get("/api/v1/problems/a-plus-b");
  expect(problemResponse.ok()).toBeTruthy();
  const problem = (await problemResponse.json()) as { id: number };
  const sources = ["ac.cpp", "wa.cpp"].map((name) =>
    readFileSync(resolve(__dirname, "../judge-fixtures", name), "utf8"),
  );
  const submissionIds: string[] = [];
  for (const sourceCode of sources) {
    const response = await page.request.post("/api/v1/submissions", {
      data: { problemId: problem.id, language: "cpp20", sourceCode },
    });
    expect(response.ok()).toBeTruthy();
    const created = (await response.json()) as { submissionId: string };
    submissionIds.push(created.submissionId);
  }

  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          "/api/v1/submissions?problemSlug=a-plus-b&pageSize=20",
        );
        if (!response.ok()) return false;
        const data = (await response.json()) as {
          items: { id: string; status: string }[];
        };
        return submissionIds.every((id) =>
          data.items.some(
            (item) => item.id === id && item.status === "FINISHED",
          ),
        );
      },
      { timeout: 30_000 },
    )
    .toBeTruthy();

  await page.goto("/submissions");
  const table = page.getByRole("table", { name: "提交记录列表" });
  await expect(table).toBeVisible();
  await expect(table).toContainText("AC");
  await expect(table).toContainText("WA");
  await expect(table).toContainText("admin");
  await expect(table.locator("thead th")).toHaveText([
    "结果",
    "题目",
    "提交用户",
    "语言",
    "通过",
    "耗时",
    "内存",
    "提交时间",
    "操作",
  ]);

  const rows = table.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThanOrEqual(2);
  const geometry = await table.evaluate((element) => {
    const box = (cell: Element) => {
      const rect = cell.getBoundingClientRect();
      return { left: rect.left, width: rect.width };
    };
    return {
      headers: Array.from(element.querySelectorAll("thead th"), box),
      rows: Array.from(element.querySelectorAll("tbody tr"))
        .slice(0, 2)
        .map((row) => Array.from(row.querySelectorAll("td"), box)),
    };
  });
  expect(geometry.rows).toHaveLength(2);
  for (const row of geometry.rows) {
    expect(row).toHaveLength(geometry.headers.length);
    row.forEach((cell, index) => {
      expect(cell.left).toBeCloseTo(geometry.headers[index].left, 0);
      expect(cell.width).toBeCloseTo(geometry.headers[index].width, 0);
    });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const region = page.getByRole("region", { name: "提交记录列表" });
  await expect
    .poll(() =>
      region.evaluate((element) => element.scrollWidth > element.clientWidth),
    )
    .toBeTruthy();
  await region.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  await expect
    .poll(() => region.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);

  await rows.first().getByRole("link", { name: "详情", exact: true }).click();
  await expect(page).toHaveURL(/\/submissions\/[0-9a-f-]{36}$/);
});
