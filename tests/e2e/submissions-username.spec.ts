import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { getAdminCookies, registerRegularUser } from "./admin-session";

let adminCookies: Awaited<ReturnType<typeof getAdminCookies>> = [];

test.beforeAll(async ({ browser }) => {
  adminCookies = await getAdminCookies(browser);
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

async function createSubmission(
  page: Page,
  problemId: number,
): Promise<string> {
  const sourceCode = readFileSync(
    resolve(__dirname, "../judge-fixtures/ac.cpp"),
    "utf8",
  );
  const response = await page.request.post("/api/v1/submissions", {
    data: { problemId, language: "cpp20", sourceCode },
  });
  expect(response.ok()).toBeTruthy();
  const created = (await response.json()) as { submissionId: string };
  return created.submissionId;
}

test("filters by submission username and shows the author on detail", async ({
  page,
  browser,
}) => {
  const problemResponse = await page.request.get("/api/v1/problems/a-plus-b");
  expect(problemResponse.ok()).toBeTruthy();
  const problem = (await problemResponse.json()) as { id: number };
  const adminSubmissionId = await createSubmission(page, problem.id);

  const userContext = await browser.newContext();
  const userPage = await userContext.newPage();
  const username = await registerRegularUser(browser, userPage, "s1");
  const userSubmissionId = await createSubmission(userPage, problem.id);
  const userCookies = await userContext.cookies();
  await userContext.close();

  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          "/api/v1/submissions?scope=all&pageSize=20",
        );
        if (!response.ok()) return false;
        const data = (await response.json()) as {
          items: { id: string; status: string }[];
        };
        return [adminSubmissionId, userSubmissionId].every((id) =>
          data.items.some(
            (item) => item.id === id && item.status === "FINISHED",
          ),
        );
      },
      { timeout: 30_000 },
    )
    .toBeTruthy();

  await page.goto("/submissions");
  await page.getByRole("button", { name: "全部提交" }).click();
  const table = page.getByRole("table", { name: "提交记录列表" });
  await expect(table).toContainText("admin");
  await expect(table).toContainText(username);

  const search = page.getByRole("searchbox", { name: "按提交用户名搜索" });
  await search.fill(username.toUpperCase());
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(username);

  await rows.first().getByRole("link", { name: "详情", exact: true }).click();
  await expect(page).toHaveURL(/\/submissions\/[0-9a-f-]{36}$/);
  await expect(page.getByText("提交用户", { exact: true })).toBeVisible();
  await expect(page.getByText(username, { exact: true })).toBeVisible();

  const isolatedContext = await browser.newContext();
  await isolatedContext.addCookies(userCookies);
  const isolatedPage = await isolatedContext.newPage();
  await isolatedPage.goto("/submissions");
  await expect(
    isolatedPage.getByRole("button", { name: "全部提交" }),
  ).toHaveCount(0);
  await isolatedPage
    .getByRole("searchbox", { name: "按提交用户名搜索" })
    .fill("admin");
  await expect(
    isolatedPage.getByText("暂无匹配的提交记录", { exact: true }),
  ).toBeVisible();
  await expect(
    isolatedPage.getByRole("table", { name: "提交记录列表" }),
  ).toHaveCount(0);
  await isolatedContext.close();
});
