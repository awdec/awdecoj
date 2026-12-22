import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { randomUUID } from "node:crypto";

type Cookie = Awaited<ReturnType<BrowserContext["cookies"]>>[number];

const globalState = globalThis as typeof globalThis & {
  __ojAdminCookies?: Cookie[];
};

const testUsername = process.env.OJ_TEST_USERNAME ?? "admin";
const testPassword = process.env.OJ_TEST_PASSWORD ?? "admin_dev_password";

/**
 * Logs in as the test admin once per Playwright worker process so non-auth E2E
 * specs do not exhaust AUTH_RATE_IP_PER_MIN=10 on 127.0.0.1.
 */
export async function getAdminCookies(browser: Browser): Promise<Cookie[]> {
  if (globalState.__ojAdminCookies) {
    return globalState.__ojAdminCookies;
  }

  const context = await browser.newContext();
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await context.request.post("/api/v1/auth/login", {
        data: { username: testUsername, password: testPassword },
      });
      if (response.ok()) {
        const cookies = await context.cookies();
        globalState.__ojAdminCookies = cookies;
        return cookies;
      }
      if (response.status() === 429 && attempt < 3) {
        const retryAfter = Number(response.headers()["retry-after"] ?? "15");
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(1, retryAfter) * 1000),
        );
        continue;
      }
      throw new Error(
        `admin login failed with ${response.status()}: ${await response.text()}`,
      );
    }
    throw new Error("admin login failed after retries");
  } finally {
    await context.close();
  }
}

// 三个浏览器共用 Dev 的 IP 限额。仅重试服务端明确拒绝的请求，避免重复注册。
export async function submitAuthForm(page: Page, action: "login" | "register") {
  const name = action === "login" ? "登录" : "注册";
  const button = page
    .locator("#main-content")
    .getByRole("button", { name, exact: true });
  for (let attempt = 0; attempt < 4; attempt++) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === `/api/v1/auth/${action}`,
      ),
      button.click(),
    ]);
    if (response.status() !== 429) return;
    const seconds = Number(response.headers()["retry-after"]);
    if (
      attempt === 3 ||
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > 60
    ) {
      throw new Error(`${name}被限流，HTTP 429，Retry-After=${seconds}`);
    }
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
}

export async function registerRegularUser(
  browser: Browser,
  page: Page,
  prefix: "r0" | "r1" | "g4" | "s1",
) {
  const admin = await browser.newContext();
  let code: string;
  try {
    await admin.addCookies(await getAdminCookies(browser));
    const response = await admin.request.post("/api/v1/admin/invitations", {
      data: { note: `${prefix}-e2e`, maxUses: 1 },
    });
    expect(response.ok()).toBeTruthy();
    const invite: unknown = await response.json();
    if (
      !invite ||
      typeof invite !== "object" ||
      !("code" in invite) ||
      typeof invite.code !== "string"
    ) {
      throw new Error("创建测试邀请码失败");
    }
    code = invite.code;
  } finally {
    await admin.close();
  }
  const username = `${prefix}_${randomUUID().slice(0, 12).replace("-", "")}`;
  await page.goto("/register");
  await page.getByLabel("邀请码").fill(code);
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(randomUUID());
  await submitAuthForm(page, "register");
  await expect(page).toHaveURL(/\/problems/);
  return username;
}
