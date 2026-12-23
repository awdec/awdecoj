import { expect, test } from "@playwright/test";

import { submitAuthForm } from "./admin-session";

const testUsername = process.env.OJ_TEST_USERNAME ?? "admin";
const testPassword = process.env.OJ_TEST_PASSWORD ?? "admin_dev_password";

test("unauthenticated visitor is redirected to login", async ({ page }) => {
  await page.goto("/problems");
  await expect(page).toHaveURL(/\/login\?redirect=/);
  await expect(page.getByRole("heading", { name: "登录 Modern OJ" })).toBeVisible();
});

test("login with valid credentials redirects to problems", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("用户名").fill(testUsername);
  await page.getByLabel("密码").fill(testPassword);
  await submitAuthForm(page, "login");
  await expect(page).toHaveURL(/\/problems/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("题库");
});

test("login with invalid credentials shows error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("用户名").fill("nonexistent");
  await page.getByLabel("密码").fill("wrongpassword");
  await submitAuthForm(page, "login");
  await expect(page.getByText("invalid username or password")).toBeVisible();
});

test("register requires invitation code", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("邀请码").fill("INVALIDCODE");
  await page.getByLabel("用户名").fill("newuser");
  await page.getByLabel("密码").fill("newpassword123");
  await submitAuthForm(page, "register");
  await expect(page.getByText(/invitation code is invalid/)).toBeVisible();
});

test("logout clears session and redirects to login", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("用户名").fill(testUsername);
  await page.getByLabel("密码").fill(testPassword);
  await submitAuthForm(page, "login");
  await expect(page).toHaveURL(/\/problems/);

  await page.getByTitle("登出").click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/problems");
  await expect(page).toHaveURL(/\/login\?redirect=/);
});

test("user profile page displays stats", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("用户名").fill(testUsername);
  await page.getByLabel("密码").fill(testPassword);
  await submitAuthForm(page, "login");
  await expect(page).toHaveURL(/\/problems/);
  await page.waitForLoadState("networkidle");

  await page.goto(`/users/${testUsername}`);
  await expect(page.getByText(`@${testUsername}`)).toBeVisible();
  await expect(page.getByText("总提交", { exact: true })).toBeVisible();
  await expect(page.getByText("近 365 天提交热力图")).toBeVisible();
  await expect(page.getByRole("button", { name: "编辑资料" })).toBeVisible();
  await page.getByRole("button", { name: "编辑资料" }).click();
  await expect(page.getByText("编辑个人资料")).toBeVisible();
  await expect(page.getByLabel("个人简介")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("admin creates invitation, new user registers, sees 403 on admin and updates profile", async ({
  page,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("用户名").fill(testUsername);
  await page.getByLabel("密码").fill(testPassword);
  await submitAuthForm(page, "login");
  await expect(page).toHaveURL(/\/problems/);
  await page.waitForLoadState("networkidle");

  await page.goto("/admin/invitations");
  await expect(page.getByRole("heading", { name: "邀请码管理" })).toBeVisible();
  const noteText = `e2e-${Date.now()}`;
  await page.getByLabel("备注").fill(noteText);
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByText(noteText)).toBeVisible();

  const codeText = await page
    .getByTestId("invitation-row")
    .filter({ hasText: noteText })
    .locator("p.font-mono")
    .first()
    .textContent();
  expect(codeText).toBeTruthy();

  const userContext = await browser.newContext();
  const userPage = await userContext.newPage();
  const username = `u_${Date.now().toString().slice(-8)}`;
  await userPage.goto("/register");
  await userPage.getByLabel("邀请码").fill((codeText ?? "").trim().toLowerCase());
  await userPage.getByLabel("用户名").fill(username);
  await userPage.getByLabel("密码").fill("register_pass_123");
  await submitAuthForm(userPage, "register");
  await expect(userPage).toHaveURL(/\/problems/);
  await userPage.waitForLoadState("networkidle");

  // Regular user cannot access admin invitations page.
  await userPage.goto("/admin/invitations");
  await expect(userPage.getByText("权限不足")).toBeVisible();

  // Regular user can update profile and revoke other sessions.
  await userPage.goto(`/users/${username}`);
  await userPage.getByRole("button", { name: "编辑资料" }).click();
  await userPage.getByRole("radio", { name: "围巾企鹅" }).check();
  await userPage.getByLabel("个人简介").fill("E2E profile bio");
  await userPage.getByRole("button", { name: "保存资料" }).click();
  await expect(userPage.getByText("个人资料已更新")).toBeVisible();
  await userPage.getByRole("tab", { name: "账号安全" }).click();
  await userPage.getByRole("button", { name: "吊销其他设备会话" }).click();
  await expect(userPage.getByText("已吊销除当前设备外的所有会话")).toBeVisible();
  await userPage.reload();
  await expect(userPage.getByRole("img", { name: "围巾企鹅" })).toHaveJSProperty("naturalWidth", 192);

  await userContext.close();
});
