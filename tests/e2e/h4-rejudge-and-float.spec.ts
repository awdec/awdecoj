import { expect, test } from "@playwright/test";

import {
  getAdminCookies,
  openAdminDestination,
  setJudgeModeOnProfile,
} from "./admin-session";

test("v0.5 float_eps checker, rejudge workflow, judge attempts history and queue overview", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/problems");
  await expect(page).toHaveURL(/\/problems/);

  // Create a floating-point problem through the management hub.
  await openAdminDestination(page, "出题后台");
  await page.getByRole("link", { name: "新建题目" }).click();

  const suffix = Date.now().toString().slice(-6);
  const code = `PF${suffix}`;
  const slug = `float-e2e-${suffix}`;
  const title = `V0.5 浮点误差 ${suffix}`;

  await page.getByLabel("题号（Code）").fill(code);
  await page.getByLabel("URL Slug").fill(slug);
  await page.getByLabel("题目标题").fill(title);
  await page
    .getByLabel("题面 Markdown")
    .fill("## 浮点除法\n\n输出 $a / b$，允许 $10^{-4}$ 误差。");
  await page.getByRole("button", { name: "创建草稿并进入工作台" }).click();
  await expect(page).toHaveURL(/\/admin\/problems\/\d+/);

  // Configure float_eps checker (absEps=1e-4, relEps=1e-4) and generate inline testset.
  await page.getByRole("tab", { name: "测试集与样例" }).click();
  await page.getByLabel("比较器模式").selectOption("float_eps");
  await page.getByLabel("绝对误差 absEps").fill("0.0001");
  await page.getByLabel("相对误差 relEps").fill("0.0001");

  await page.getByLabel("用例 1 输入").fill("1 3\n");
  await page.getByLabel("用例 1 输出").fill("0.33333333\n");
  await page.getByRole("button", { name: "生成新测试集版本" }).click();
  await expect(page.getByText(/已从在线用例生成测试集 v1/)).toBeVisible();
  await page.getByRole("button", { name: "激活此测试集" }).click();
  await expect(page.getByText("已激活", { exact: true })).toBeVisible();

  // Verify slightly rounded output (0.33333) passes AC under float_eps=1e-4!
  await page.getByRole("tab", { name: "标程验题" }).click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(
    "#include <iostream>\nint main(){std::cout << 0.33333 << '\\n';}\n",
  );
  await page.getByRole("button", { name: "一键运行标程验题" }).click();
  await expect(page.getByText("通过 1/1")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("body")).toContainText("AC");

  // Publish, submit once via public problem page, then trigger submission rejudge & inspect attempts.
  await page.getByRole("button", { name: "公开发布" }).click();
  await expect(page.getByText("已发布 PUBLIC")).toBeVisible();

  await setJudgeModeOnProfile(page, "ioi");
  await page.goto(`/problems/${slug}`);
  await expect(page.getByRole("group", { name: "提交赛制" })).toHaveCount(0);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(
    "#include <iostream>\nint main(){std::cout << 0.33333 << '\\n';}\n",
  );
  await page.getByRole("button", { name: "提交代码" }).click();
  await expect(
    page.getByRole("dialog", { name: "提交判题结果" }),
  ).toBeVisible();
  await expect(page.getByText("1/1", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("link", { name: "查看提交详情" }).click();
  await expect(page).toHaveURL(/\/submissions\//);

  // Trigger single submission rejudge from submission detail and wait until attempt #2 has a verdict
  // (the attempt row exists from the moment of claiming, so its presence alone proves nothing).
  await page.getByRole("button", { name: "触发重判" }).click();
  await page.getByRole("button", { name: "历次评测" }).click();
  const attemptsDialog = page.getByRole("dialog");
  await expect(attemptsDialog).toContainText("管理端重判", { timeout: 30_000 });
  await expect(attemptsDialog).toContainText("#2", { timeout: 30_000 });
  await expect(attemptsDialog).not.toContainText("未完成", { timeout: 30_000 });
  await expect(attemptsDialog).not.toContainText("已中止");
  await page.getByRole("button", { name: "关闭" }).click();

  // Trigger problem-wide batch rejudge in /admin/rejudge (behind a confirmation) and wait for the
  // batch to actually finish before checking /admin/system.
  await openAdminDestination(page, "重判中心");
  await expect(page.getByRole("heading", { name: "重判中心" })).toBeVisible();
  const targetOpt = await page
    .getByLabel("目标题目")
    .locator("option", { hasText: code })
    .getAttribute("value");
  await page.getByLabel("目标题目").selectOption(targetOpt!);
  await page.getByRole("button", { name: "触发整题重判" }).click();
  await expect(
    page.getByRole("dialog", { name: "确认对整题重判？" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "开始重判" }).click();
  await expect(page.getByText(/已发起整题重判批次/)).toBeVisible();
  await expect(page.getByText("FINISHED", { exact: true }).first()).toBeVisible(
    { timeout: 30_000 },
  );

  await page.getByRole("link", { name: "查看队列监控", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "队列健康监控" }),
  ).toBeVisible();
  await expect(page.getByText("judge.realtime")).toBeVisible();
  await expect(page.getByText("judge.rejudge")).toBeVisible();

  // Archive the temporary problem so repeated runs do not pollute /problems.
  await page.goto("/admin/problems");
  await page.getByLabel("搜索后台题目").fill(code);
  const targetRow = page
    .getByTestId("admin-problem-row")
    .filter({ hasText: code });
  await expect(targetRow).toBeVisible();
  await targetRow.click();
  await page.getByRole("button", { name: "归档下线" }).click();
  await expect(page.getByText("已归档 ARCHIVED")).toBeVisible();
});
