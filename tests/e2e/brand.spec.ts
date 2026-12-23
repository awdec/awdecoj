import { expect, test } from "@playwright/test";

test("登录和注册共用折叠 M，并提供标签页图标", async ({ page }) => {
  for (const [path, width] of [
    ["/login", 1280],
    ["/register", 375],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    const header = page
      .getByRole("link", { name: "Modern OJ", exact: true })
      .locator("img");
    const mark = page.locator("main img");
    await expect(header).toHaveCSS("width", "36px");
    await expect(mark).toHaveCSS("width", "64px");
    await expect(mark).toHaveAttribute(
      "src",
      (await header.getAttribute("src"))!,
    );
    await mark.evaluate((img: HTMLImageElement) => img.decode());
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  for (const type of ["image/svg+xml", "image/png", "image/x-icon"]) {
    const icon = page.locator(`link[rel="icon"][type="${type}"]`);
    await icon.evaluate(async (link: HTMLLinkElement) => {
      const image = new Image();
      image.src = link.href;
      await image.decode();
    });
  }
});
