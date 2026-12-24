import { expect, test } from "@playwright/test";

import {
  getAdminCookies,
  openAdminDestination,
  registerRegularUser,
} from "./admin-session";

test("admin creates draft problem with KaTeX preview, uploads cases, verifies solution, publishes and archives", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/problems");
  await expect(page).toHaveURL(/\/problems/);

  // Navigate through the username menu and management hub to the problem workbench.
  await openAdminDestination(page, "出题后台");
  await expect(page).toHaveURL(/\/admin\/problems/);
  await expect(page.getByRole("heading", { name: "出题后台" })).toBeVisible();

  await page.getByRole("link", { name: "新建题目" }).click();
  await expect(page).toHaveURL(/\/admin\/problems\/new/);

  const suffix = Date.now().toString().slice(-6);
  const code = `PE${suffix}`;
  const slug = `e2e-prob-${suffix}`;
  const title = `E2E 测试题 ${suffix}`;

  await page.getByLabel("题号（Code）").fill(code);
  await page.getByLabel("URL Slug").fill(slug);
  await page.getByLabel("题目标题").fill(title);
  await page.getByLabel("题面 Markdown").fill("## 题目描述\n\n计算 $a + b$。");
  await expect(
    page.getByTestId("statement-preview").locator(".katex"),
  ).toBeVisible();

  const image = page
    .getByTestId("statement-preview")
    .getByRole("img", { name: "示意图" });
  const png = await page
    .getByTestId("statement-preview")
    .locator(".katex")
    .first()
    .screenshot();
  await page
    .getByLabel("选择题面图片")
    .setInputFiles({ name: "示意图.png", mimeType: "image/png", buffer: png });
  await expect
    .poll(() =>
      image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  const imagePath = await image.getAttribute("src");
  expect(imagePath).toMatch(/^\/api\/v1\/statement-images\/[0-9a-f]{64}\.png$/);
  await page.getByRole("button", { name: "创建草稿并进入工作台" }).click();
  await expect(page).toHaveURL(/\/admin\/problems\/\d+/);
  await expect(page.getByText("草稿 DRAFT")).toBeVisible();
  await expect(image).toHaveAttribute("src", imagePath!);

  const userContext = await browser.newContext();
  const userPage = await userContext.newPage();
  expect((await userContext.request.get(imagePath!)).status()).toBe(401);
  await userPage.goto("/admin/problems");
  await expect(userPage).toHaveURL(/\/login/);
  await registerRegularUser(browser, userPage, "g4");
  const publicImagePath = imagePath + "?problem=" + slug;
  expect((await userContext.request.get(publicImagePath)).status()).toBe(404);

  // Create testset from inline cases (1 public sample + 1 hidden case) and activate.
  await page.getByRole("tab", { name: "测试集与样例" }).click();
  await page.getByLabel("用例 1 输入").fill("10 20\n");
  await page.getByLabel("用例 1 输出").fill("30\n");
  await page.getByRole("button", { name: "新增用例" }).click();
  await page.getByLabel("用例 2 输入").fill("SECRET_E2E_CASE\n");
  await page.getByLabel("用例 2 输出").fill("42\n");
  // Uncheck public sample on case 2.
  await page.getByLabel("用例 2 公开样例").uncheck();

  await page.getByRole("button", { name: "生成新测试集版本" }).click();
  await expect(page.getByText(/已从在线用例生成测试集 v1/)).toBeVisible();
  await page.getByRole("button", { name: "激活此测试集" }).click();
  await expect(page.getByText("已激活", { exact: true })).toBeVisible();

  // Verify solution via go-judge worker.
  await page.getByRole("tab", { name: "标程验题" }).click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(
    "#include <iostream>\n#include <string>\nint main(){std::string s; std::cin>>s; if(s==\"SECRET_E2E_CASE\") std::cout<<42<<'\\n'; else std::cout<<30<<'\\n';}\n",
  );
  await page.getByRole("button", { name: "一键运行标程验题" }).click();
  await expect(page.getByText("通过 2/2")).toBeVisible({ timeout: 30_000 });

  // Publish problem and verify public visibility & hidden-data isolation.
  await page.getByRole("button", { name: "公开发布" }).click();
  await expect(page.getByText("已发布 PUBLIC")).toBeVisible();

  await page.goto(`/problems/${slug}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await userPage.goto(`/problems/${slug}`);
  const publishedImage = userPage.getByRole("img", { name: "示意图" });
  await expect(publishedImage).toHaveAttribute("src", publicImagePath);
  await expect
    .poll(() =>
      publishedImage.evaluate(
        (node) => (node as HTMLImageElement).naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
  await expect(page.getByText("10 20")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("SECRET_E2E_CASE");

  // Archive problem so it no longer appears on public problem detail.
  await page.goto("/admin/problems");
  await page.getByLabel("搜索后台题目").fill(code);
  const targetRow = page
    .getByTestId("admin-problem-row")
    .filter({ hasText: code });
  await expect(targetRow).toBeVisible();
  await targetRow.click();
  await page.getByRole("button", { name: "归档下线" }).click();
  await expect(page.getByText("已归档 ARCHIVED")).toBeVisible();
  expect((await userContext.request.get(publicImagePath)).status()).toBe(404);
  await userContext.close();

  await page.goto(`/problems/${slug}`);
  await expect(page.getByText("题目不存在")).toBeVisible();
});
