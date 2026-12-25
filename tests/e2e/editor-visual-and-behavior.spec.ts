import { expect, test, type Page } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

const adminUserId = "00000000-0000-0000-0000-000000000001";
const draftKey = (language: "cpp20" | "python3") =>
  `modern-oj:draft:v3:${adminUserId}:a-plus-b:${language}`;

let adminCookies: Awaited<ReturnType<typeof getAdminCookies>> = [];

test.beforeAll(async ({ browser }) => {
  adminCookies = await getAdminCookies(browser);
});

test.beforeEach(async ({ context }) => {
  await context.addCookies(adminCookies);
});

async function setEditorSource(page: Page, source: string) {
  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(source);
}

async function readDraftSource(page: Page, language: "cpp20" | "python3") {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { source?: unknown };
    return typeof parsed.source === "string" ? parsed.source : null;
  }, draftKey(language));
}

async function measureEditorContrast(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    const toRgb = (css: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    };
    const linear = (value: number) => {
      const s = value / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb: number[]) =>
      0.2126 * linear(rgb[0]) +
      0.7152 * linear(rgb[1]) +
      0.0722 * linear(rgb[2]);
    const bgCss = getComputedStyle(
      document.querySelector(".cm-editor")!,
    ).backgroundColor;
    const lbg = luminance(toRgb(bgCss));
    let minRatio = Infinity;
    document.querySelectorAll(".cm-line span").forEach((span) => {
      const lfg = luminance(toRgb(getComputedStyle(span).color));
      minRatio = Math.min(
        minRatio,
        (Math.max(lfg, lbg) + 0.05) / (Math.min(lfg, lbg) + 0.05),
      );
    });
    return minRatio;
  });
}

test("editor chrome unifies backgrounds, aligns card bottoms and keeps AA syntax contrast", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const theme of ["dark", "light"] as const) {
    await page.goto("/problems/a-plus-b?lang=cpp20");
    await page.evaluate(
      (value) => localStorage.setItem("modern-oj-theme", value),
      theme,
    );
    await page.reload();
    await page.locator(".cm-editor").waitFor();
    await page.getByRole("button", { name: "C++20", exact: true }).click();

    const surfaces = await page.evaluate(() => {
      const rgb = (color: string) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data)
          .slice(0, 3)
          .join(",");
      };
      return {
        editor: rgb(
          getComputedStyle(document.querySelector(".cm-editor")!)
            .backgroundColor,
        ),
        gutter: rgb(
          getComputedStyle(document.querySelector(".cm-gutters")!)
            .backgroundColor,
        ),
        bgToken: getComputedStyle(document.documentElement)
          .getPropertyValue("--editor-bg")
          .trim(),
      };
    });
    expect(surfaces.gutter).toBe(surfaces.editor);
    expect(await measureEditorContrast(page)).toBeGreaterThanOrEqual(4.5);

    const leftCard = page.locator('section[aria-label="题面"] > div').first();
    const rightCard = page
      .locator('section[aria-label="代码与提交"] > div > div')
      .first();
    const leftBox = (await leftCard.boundingBox())!;
    const rightBox = (await rightCard.boundingBox())!;
    expect(
      Math.abs(leftBox.y + leftBox.height - (rightBox.y + rightBox.height)),
    ).toBeLessThanOrEqual(2);

    // 补全菜单选中态：候选名与右侧说明文字均使用 primary-foreground 且清晰可读。
    await page.locator(".cm-content").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("ios::", { delay: 25 });
    const menu = page.locator(".cm-tooltip-autocomplete");
    await expect(menu).toBeVisible();
    const selectedColors = await menu.evaluate((el) => {
      const selected = el.querySelector('li[aria-selected="true"]')!;
      const label = selected.querySelector(".cm-completionLabel")!;
      const detail = selected.querySelector(".cm-completionDetail")!;
      return {
        bg: getComputedStyle(selected).backgroundColor,
        label: getComputedStyle(label).color,
        detail: getComputedStyle(detail).color,
        primary: getComputedStyle(document.documentElement)
          .getPropertyValue("--primary")
          .trim(),
      };
    });
    expect(selectedColors.bg).toBe(selectedColors.primary);
    expect(selectedColors.label).toBe(selectedColors.detail);
    await page.keyboard.press("Escape");
    // 清掉测试输入，避免影响后续步骤。
    await setEditorSource(
      page,
      "#include <bits/stdc++.h>\nint main(){return 0;}\n",
    );

    await page.getByRole("button", { name: "Python 3", exact: true }).click();
    await expect(page.locator(".cm-py-keyword").first()).toBeVisible();
    expect(await measureEditorContrast(page)).toBeGreaterThanOrEqual(4.5);
  }
});

test("problem language URLs open their own draft even when preferred language differs", async ({
  page,
}) => {
  await page.goto("/problems/a-plus-b?lang=python3");
  await page.locator(".cm-editor").waitFor();
  const marker = `# draft-lang-card-marker-${Date.now()}`;
  await setEditorSource(page, marker);
  await page.evaluate(
    ([key, source]) => {
      localStorage.setItem(
        key,
        JSON.stringify({ source, updatedAt: Date.now() }),
      );
      localStorage.setItem("modern-oj:editor-language", "cpp20");
    },
    [draftKey("python3"), marker] as const,
  );

  await page.goto("/problems/a-plus-b?lang=python3");

  await expect(page).toHaveURL(/\/problems\/a-plus-b\?lang=python3/);
  await expect(
    page.getByRole("button", { name: "Python 3", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".cm-content")).toContainText(
    "draft-lang-card-marker",
  );
});

test("invalid custom input never triggers toolbar run and sample polling survives dialog close", async ({
  page,
}) => {
  let samplePosts = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/run-samples")
    ) {
      samplePosts += 1;
    }
  });

  await page.goto("/problems/a-plus-b?lang=python3");
  await page.locator(".cm-editor").waitFor();
  await setEditorSource(
    page,
    "import sys\nprint(sum(map(int, sys.stdin.read().split())))\n",
  );

  const sampleRunButton = () =>
    page.getByRole("dialog", { name: "在线样例自测" }).getByRole("button", {
      name: /^(重新运行|运行公开样例)$/,
    });
  const customRunButton = () =>
    page.getByRole("dialog", { name: "自定义测试" }).getByRole("button", {
      name: /^(重新运行|运行测试)$/,
    });

  // 自定义测试按钮位于运行样例左侧。
  const customButton = page.getByRole("button", {
    name: "自定义测试",
    exact: true,
  });
  const samplesButton = page.getByRole("button", {
    name: "运行样例",
    exact: true,
  });
  const customBox = (await customButton.boundingBox())!;
  const samplesBox = (await samplesButton.boundingBox())!;
  expect(customBox.x + customBox.width).toBeLessThanOrEqual(samplesBox.x + 1);

  await samplesButton.click();
  const sampleDialog = page.getByRole("dialog", { name: "在线样例自测" });
  await expect(sampleDialog).toBeVisible();
  await expect(
    sampleDialog.getByRole("group", { name: "自测输入方式" }),
  ).toHaveCount(0);
  await expect(sampleRunButton()).toBeEnabled({ timeout: 30_000 });
  expect(samplePosts).toBe(1);
  await page.keyboard.press("Escape");
  await expect(sampleDialog).toHaveCount(0);

  // 打开自定义测试不自动发送请求；输入超限时禁用运行，且不影响运行样例。
  await customButton.click();
  const customDialog = page.getByRole("dialog", { name: "自定义测试" });
  await expect(customDialog).toBeVisible();
  await expect(
    customDialog.getByRole("group", { name: "自测输入方式" }),
  ).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(samplePosts).toBe(1);

  await customDialog.locator("#custom-sample-input").fill("汉".repeat(1400));
  await expect(
    customDialog.getByText("自定义输入超过 4 KiB 上限，请精简后再运行。"),
  ).toBeVisible();
  await expect(customRunButton()).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(customDialog).toHaveCount(0);

  // 自定义输入超限后，点击运行样例仍可正常跑公开样例。
  await samplesButton.click();
  await expect(sampleDialog).toBeVisible();
  await expect(sampleRunButton()).toBeEnabled({ timeout: 30_000 });
  expect(samplePosts).toBe(2);
  await page.keyboard.press("Escape");
  await expect(sampleDialog).toHaveCount(0);

  await customButton.click();
  const reopened = page.getByRole("dialog", { name: "自定义测试" });
  await expect(reopened).toBeVisible();
  await expect(
    reopened.getByText("自定义输入超过 4 KiB 上限，请精简后再运行。"),
  ).toBeVisible();
  await page.waitForTimeout(400);
  expect(samplePosts).toBe(2);

  // 修正输入后在弹窗内运行，随后立即关闭弹窗：后台轮询继续，工具栏保持 busy 直至完成后恢复。
  await reopened.locator("#custom-sample-input").fill("3 4");
  await expect(customRunButton()).toBeEnabled();
  await customRunButton().click();
  await page.keyboard.press("Escape");
  await expect(reopened).toHaveCount(0);

  await expect(samplesButton).toBeEnabled({ timeout: 30_000 });
  await expect(customButton).toBeEnabled({ timeout: 30_000 });
  await page.waitForTimeout(700);
  expect(samplePosts).toBe(3);
});

test("pagehide flushes drafts inside the debounce window", async ({ page }) => {
  await page.goto("/problems/a-plus-b?lang=cpp20");
  await page.locator(".cm-content").waitFor();
  await setEditorSource(page, "// pagehide-flush-marker");
  // 不等待 350ms 防抖，直接派发 pagehide 后同步读取 localStorage。
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await readDraftSource(page, "cpp20")).toContain(
    "pagehide-flush-marker",
  );
});

test.describe("mobile editor workspace", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("keeps submit actions in first screen and preserves undo across tab switches", async ({
    page,
  }) => {
    await page.goto("/problems/a-plus-b?lang=cpp20");
    await expect(page.locator(".cm-editor")).toHaveCount(0);

    await page.getByRole("tab", { name: "代码与提交" }).click();
    await expect(page.locator(".cm-editor")).toBeVisible();

    const toolbarHeight = await page
      .getByRole("group", { name: "选择编程语言" })
      .evaluate((el) => el.parentElement!.getBoundingClientRect().height);
    expect(toolbarHeight).toBeLessThanOrEqual(48);

    for (const name of ["自定义测试", "运行样例", "提交代码"]) {
      const box = (await page
        .getByRole("button", { name, exact: true })
        .boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
    }

    const content = page.locator(".cm-content");
    await content.click();
    await page.keyboard.press("End");
    await page.keyboard.type("\n// keep-alive-undo-check", { delay: 15 });
    await expect(content).toContainText("keep-alive-undo-check");

    await page.getByRole("tab", { name: "题面与样例" }).click();
    await expect(page.getByRole("heading", { name: "题面" })).toBeVisible();
    await expect(page.locator(".cm-editor")).toHaveCount(1);

    await page.getByRole("tab", { name: "代码与提交" }).click();
    await expect(content).toContainText("keep-alive-undo-check");
    await content.click();
    await page.keyboard.press("Control+Z");
    await expect(content).not.toContainText("keep-alive-undo-check");
  });
});
