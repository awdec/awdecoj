import { expect, test } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

test("guest can view changelog and about pages via footer links", async ({
  page,
}) => {
  await page.goto("/login");
  const footerNav = page.getByRole("navigation", { name: "页脚导航" });
  await expect(footerNav.getByRole("link", { name: "更新日志" })).toBeVisible();
  await expect(footerNav.getByRole("link", { name: "关于" })).toBeVisible();

  await footerNav.getByRole("link", { name: "更新日志" }).click();
  await expect(page).toHaveURL(/\/changelog\/?$/);
  await expect(
    page.getByRole("heading", { name: "更新日志", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("当前基线")).toBeVisible();
  await expect(page.getByText("v1.2.2", { exact: true })).toBeVisible();
  await expect(page.getByText("v1.2.1", { exact: true })).toBeVisible();
  await expect(page.getByText("v1.2.0", { exact: true })).toBeVisible();
  await expect(page.getByText("v1.1.0", { exact: true })).toBeVisible();
  await expect(page.getByText("v0.1", { exact: true })).toBeVisible();

  const filterGroup = page.getByRole("group", { name: "筛选版本类型" });
  await filterGroup.getByRole("button", { name: "里程碑" }).click();
  await expect(page.getByText("v1.0.0", { exact: true })).toBeVisible();
  await expect(page.getByText("v1.0.6", { exact: true })).toHaveCount(0);
  await filterGroup.getByRole("button", { name: "全部版本" }).click();
  await expect(page.getByText("v1.0.6", { exact: true })).toBeVisible();

  await expect(page.getByText("后续规划")).toHaveCount(0);
  await footerNav.getByRole("link", { name: "关于" }).click();
  await expect(page).toHaveURL(/\/about\/?$/);
  await expect(
    page.getByRole("heading", { name: "关于 Modern OJ", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("awdec", { exact: true })).toBeVisible();
  const authorAvatar = page.getByRole("img", { name: "awdec" });
  await expect(authorAvatar).toBeVisible();
  await expect(authorAvatar).toHaveJSProperty("complete", true);
  await expect
    .poll(() =>
      authorAvatar.evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(
    page.getByText(
      "Modern OJ 由 awdec 设计与维护，聚焦于「真实安全的沙箱判题」「克制流畅的做题工作台」。项目持续围绕个人算法训练体验迭代。",
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/第 50 届 ICPC 区域赛金奖.*第六届传智杯全国第二名。/),
  ).toBeVisible();
  await expect(
    page.getByText(/浙江理工大学 ACM 集训队“学生教练”/),
  ).toBeVisible();
  await expect(
    page.getByText("ZSTUOJ 现任维护者。", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("ICPC/CCPC 历年赛站数据分析项目「XCPCAtlas」作者&维护者。", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "首页聚合全站判题脉搏、每日打卡、推荐题单与近期提交；题库支持来源/年份/算法三类标签交集筛选、三态解题状态。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      "提交记录查看，个人主页提供 20 款预设头像、365 天提交热力图、语言分布、各难度通过卡片与默认赛制切换。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      "C++20 与 Python 3 代码经独立 go-judge 沙箱真实编译运行，支持 ICPC 与 IOI 双赛制评测、在线样例自测、SSE 实时推送。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "网站功能", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "前往登录" })).toBeVisible();
});

test("signed-in user keeps access to changelog and about via palette and footer", async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies(await getAdminCookies(browser));
  await page.goto("/");
  const footerNav = page.getByRole("navigation", { name: "页脚导航" });
  await expect(footerNav).toBeVisible();

  await page.goto("/problems/a-plus-b");
  await expect(page.locator(".cm-editor")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "页脚导航" })).toHaveCount(
    0,
  );

  await page.keyboard.press("Control+k");
  const combobox = page.getByRole("combobox", { name: "搜索题目、页面或操作" });
  await combobox.fill("更新日志");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/changelog\/?$/);
  await expect(
    page.getByRole("heading", { name: "更新日志", exact: true }),
  ).toBeVisible();

  await page.keyboard.press("Control+k");
  await page
    .getByRole("combobox", { name: "搜索题目、页面或操作" })
    .fill("关于");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/about\/?$/);
  await expect(
    page.getByRole("main").getByRole("link", { name: "进入题库" }),
  ).toHaveCount(0);
});
