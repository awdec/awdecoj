import type { Browser, BrowserContext } from "@playwright/test";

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
