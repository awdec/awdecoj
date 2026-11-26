import { expect, test } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

test("v1.0 R1: XSS payload in bio does not execute on user profile", async ({
  page,
  browser,
}) => {
  // Create a dedicated user via admin invitation so we don't mutate the shared admin bio.
  const adminContext = await browser.newContext();
  await adminContext.addCookies(await getAdminCookies(browser));
  const inviteRes = await adminContext.request.post("/api/v1/admin/invitations", {
    data: { note: "r1-xss-e2e", maxUses: 1 },
  });
  expect(inviteRes.ok()).toBeTruthy();
  const invite = (await inviteRes.json()) as { code: string };
  await adminContext.close();

  const username = `r1_${Date.now().toString().slice(-8)}`;
  await page.goto("/register");
  await page.getByLabel("邀请码").fill(invite.code);
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill("r1_test_pass_123");
  await page.getByRole("button", { name: "注册", exact: true }).click();
  await expect(page).toHaveURL(/\/problems/);
  await page.waitForLoadState("networkidle");

  // Inject XSS payload into bio via the profile settings form.
  await page.goto(`/users/${username}`);
  const xssPayload =
    '<script>window.__r1Xss=1</script><img src=x onerror="window.__r1Xss=2">[bad](javascript:window.__r1Xss=3) 安全简介';
  await page.getByLabel("个人简介").fill(xssPayload);
  await page.getByRole("button", { name: "保存资料" }).click();
  await expect(page.getByText("个人资料已更新")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("user-bio")).toContainText("安全简介");

  const audit = await page.evaluate(() => {
    const main = document.querySelector("#main-content");
    return {
      xssTriggered: Boolean((window as unknown as { __r1Xss?: unknown }).__r1Xss),
      scriptCount: main ? main.querySelectorAll("script").length : -1,
      eventAttrCount: main ? main.querySelectorAll("[onerror], [onload], [onclick]").length : -1,
      dangerousHrefCount: main
        ? Array.from(main.querySelectorAll("[href], [src]")).filter((el) => {
            const val = (el.getAttribute("href") ?? el.getAttribute("src") ?? "").trim().toLowerCase();
            return (
              val.startsWith("javascript:") ||
              val.startsWith("data:") ||
              val.startsWith("vbscript:")
            );
          }).length
        : -1,
    };
  });

  expect(audit).toEqual({
    xssTriggered: false,
    scriptCount: 0,
    eventAttrCount: 0,
    dangerousHrefCount: 0,
  });

  // Burst 4 concurrent submissions as the new user: at most 3 can be in-flight simultaneously,
  // so at least one request must hit HTTP 429 with error.code === "in_flight_limit" and Retry-After.
  const problemRes = await page.request.get("/api/v1/problems/a-plus-b");
  expect(problemRes.ok()).toBeTruthy();
  const problem = (await problemRes.json()) as { id: number };

  const slowishSource =
    '#include <iostream>\nint main(){long long a,b;if(std::cin>>a>>b)std::cout<<(a+b)<<"\\n";return 0;}\n';
  const burst = await Promise.all(
    Array.from({ length: 5 }, () =>
      page.request.post("/api/v1/submissions", {
        data: { problemId: problem.id, language: "cpp20", sourceCode: slowishSource },
      }),
    ),
  );

  const limited = [];
  for (const res of burst) {
    if (res.status() === 429) {
      const retryAfter = res.headers()["retry-after"];
      const body = (await res.json()) as { error?: { code?: string } };
      limited.push({ retryAfter, code: body.error?.code });
    }
  }
  expect(limited.length).toBeGreaterThanOrEqual(1);
  expect(limited.some((item) => item.code === "in_flight_limit" && Number(item.retryAfter) >= 1)).toBeTruthy();
});
