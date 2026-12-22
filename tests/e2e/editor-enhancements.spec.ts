import { expect, test, type Page } from "@playwright/test";

import { getAdminCookies } from "./admin-session";

const userId = "00000000-0000-0000-0000-000000000001";
const draftKey = (language: "cpp20" | "python3") =>
  `modern-oj:draft:v3:${userId}:a-plus-b:${language}`;
const templatesKey = `modern-oj:code-templates:v1:${userId}`;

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

async function readStoredSource(page: Page, language: "cpp20" | "python3") {
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key),
    draftKey(language),
  );
  expect(raw).not.toBeNull();
  const parsed: unknown = JSON.parse(raw!);
  if (typeof parsed !== "object" || parsed === null || !("source" in parsed)) {
    throw new Error("stored draft has no source");
  }
  const source = parsed.source;
  if (typeof source !== "string")
    throw new Error("stored draft source is not a string");
  return source;
}

test("C++ competition snippet can be selected and expanded", async ({
  page,
}) => {
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();

  await setEditorSource(page, "dsu");
  await page.keyboard.press("Control+Space");
  const completions = page.locator(".cm-tooltip-autocomplete");
  await expect(completions).toBeVisible();
  await expect(completions).toContainText("dsu · 并查集");
  // CodeMirror ignores acceptance during its 75ms interaction-delay window.
  await page.waitForTimeout(150);
  await page.keyboard.press("Enter");

  await expect(editor).toContainText("struct DSU {");
  await expect(editor).toContainText("vector<int> parent;");
  await expect(editor).toContainText("int find(int x)");
});

test("Ctrl+S formats C++ with WASM and saves the formatted draft without submitting", async ({
  page,
}) => {
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await setEditorSource(page, "int main(){int x=1;if(x){x++;}return 0;}");

  await page.keyboard.press("Control+s");
  await expect(
    page.locator('[role="status"][aria-live="polite"]'),
  ).toContainText("格式化完成", { timeout: 30_000 });

  const formatted = await readStoredSource(page, "cpp20");
  expect(formatted).toContain("int main() {");
  expect(formatted).toContain("    int x = 1;");
  expect(formatted).toContain("    if (x) {");
  await expect(editor).toContainText("int x = 1;");
  await expect(page.getByRole("dialog", { name: "提交判题结果" })).toHaveCount(
    0,
  );
});

test("submit and sample run stay disabled while the formatter is loading", async ({
  page,
}) => {
  let releaseWasm: () => void = () => {};
  const wasmGate = new Promise<void>((resolve) => {
    releaseWasm = resolve;
  });
  await page.route("**/*.wasm*", async (route) => {
    await wasmGate;
    await route.continue();
  });
  let submitRequests = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/submissions"
    ) {
      submitRequests += 1;
    }
  });

  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await setEditorSource(page, "int main(){return 0;}");
  await page.keyboard.press("Control+s");
  const formatStatus = page.locator('[role="status"][aria-live="polite"]');
  const submit = page.getByRole("button", { name: "提交代码" });
  const runSamples = page.getByRole("button", { name: "运行样例" });
  const templates = page.getByRole("button", { name: "代码模板" });

  try {
    await expect(formatStatus).toContainText("正在格式化…");
    await expect(submit).toBeDisabled();
    await expect(runSamples).toBeDisabled();
    await expect(templates).toBeDisabled();
    await page.keyboard.press("Control+Enter");
  } finally {
    releaseWasm();
  }

  await expect(formatStatus).toContainText("格式化完成", { timeout: 30_000 });
  await expect(submit).toBeEnabled();
  await expect(runSamples).toBeEnabled();
  await expect(templates).toBeEnabled();
  expect(submitRequests).toBe(0);
  const dialog = page.getByRole("dialog", { name: "提交判题结果" });
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press("Control+Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("已完成", { timeout: 30_000 });
  expect(submitRequests).toBe(1);
});

test("Ctrl+S respects disabled draft persistence", async ({ page }) => {
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  const status = page.getByRole("group", { name: "编辑器状态" });
  await status.getByRole("button", { name: "关闭保存" }).click();
  await expect(status.getByRole("button", { name: "开启保存" })).toBeVisible();

  await setEditorSource(page, "int main(){return 0;}");
  await page.keyboard.press("Control+s");
  await expect(
    page.locator('[role="status"][aria-live="polite"]'),
  ).toContainText("格式化完成", { timeout: 30_000 });
  await expect(editor).toContainText("int main() {");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), draftKey("cpp20")),
  ).toBeNull();
});

test("Python formatting uses WASM and a parser failure preserves the source", async ({
  page,
}) => {
  await page.goto("/problems/a-plus-b");
  await page.getByRole("button", { name: "Python 3", exact: true }).click();
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await setEditorSource(
    page,
    "def main():\n    x=1\n    if x:\n        print( x )\n\nmain()",
  );

  await page.keyboard.press("Control+s");
  await expect(
    page.locator('[role="status"][aria-live="polite"]'),
  ).toContainText("格式化完成", { timeout: 30_000 });
  const formatted = await readStoredSource(page, "python3");
  expect(formatted).toContain("x = 1");
  expect(formatted).toContain("print(x)");

  const invalid = "def broken(:\n    pass";
  await setEditorSource(page, invalid);
  await page.keyboard.press("Control+s");
  await expect(
    page.locator('[role="status"][aria-live="polite"]'),
  ).toContainText("格式化失败", { timeout: 30_000 });
  await expect(editor).toContainText("def broken(:");
  await expect
    .poll(() => readStoredSource(page, "python3"))
    .toContain("def broken(:");
});

test("repeated Ctrl+S saves the latest source immediately and formats it next", async ({
  page,
}) => {
  let releaseWasm: () => void = () => {};
  const wasmGate = new Promise<void>((resolve) => {
    releaseWasm = resolve;
  });
  await page.route("**/*.wasm*", async (route) => {
    await wasmGate;
    await route.continue();
  });
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await setEditorSource(page, "int main(){return 0;}");
  await page.keyboard.press("Control+s");
  const formatStatus = page.locator('[role="status"][aria-live="polite"]');
  await expect(formatStatus).toContainText("正在格式化…");

  const updated = "int main(){return 1;}";
  await setEditorSource(page, updated);
  await page.keyboard.press("Control+s");
  try {
    // The explicit shortcut writes synchronously; do not wait for the 350ms
    // draft debounce before checking the latest source.
    expect(await readStoredSource(page, "cpp20")).toBe(updated);
  } finally {
    releaseWasm();
  }

  await expect(formatStatus).toContainText("格式化完成", { timeout: 30_000 });
  expect(await readStoredSource(page, "cpp20")).toContain("return 1;");
  await expect(editor).toContainText("return 1;");
});

test("queued formatting is cancelled when switching language", async ({ page }) => {
  let releaseWasm: () => void = () => {};
  const wasmGate = new Promise<void>((resolve) => {
    releaseWasm = resolve;
  });
  await page.route("**/*.wasm*", async (route) => {
    await wasmGate;
    await route.continue();
  });
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  const status = page.locator('[role="status"][aria-live="polite"]');

  try {
    await setEditorSource(page, "int main(){return 0;}");
    await page.keyboard.press("Control+s");
    await expect(status).toContainText("正在格式化…");

    const updated = "int main(){return 1;}";
    await setEditorSource(page, updated);
    await page.keyboard.press("Control+s");
    expect(await readStoredSource(page, "cpp20")).toBe(updated);

    await page.getByRole("button", { name: "Python 3", exact: true }).click();
    await setEditorSource(page, "print( 1 )");
  } finally {
    releaseWasm();
  }

  await expect(status).toContainText("语言已切换", { timeout: 30_000 });
  await expect(editor).toContainText("print( 1 )");
  await expect(editor).not.toContainText("print(1)");
});

test("WASM loading failure is reported as network error and can be retried", async ({
  page,
}) => {
  await page.route("**/*.wasm*", async (route) => route.abort("failed"));
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  const original = "int main(){return 0;}";
  await setEditorSource(page, original);
  await page.keyboard.press("Control+s");
  const formatStatus = page.locator('[role="status"][aria-live="polite"]');
  await expect(formatStatus).toContainText("格式化器加载失败", {
    timeout: 30_000,
  });
  await expect(formatStatus).toContainText("网络连接");
  await expect(formatStatus).not.toContainText("代码语法");
  expect(await readStoredSource(page, "cpp20")).toBe(original);

  await page.unroute("**/*.wasm*");
  await page.keyboard.press("Control+s");
  await expect(formatStatus).toContainText("格式化完成", { timeout: 30_000 });
  await expect(editor).toContainText("int main() {");
});

test("format and template actions wait for the lazy editor to become ready", async ({
  page,
}) => {
  let releaseEditor: () => void = () => {};
  const editorGate = new Promise<void>((resolve) => {
    releaseEditor = resolve;
  });
  await page.route("**/*code-editor*", async (route) => {
    await editorGate;
    await route.continue();
  });
  await page.goto("/problems/a-plus-b");
  const format = page.getByRole("button", { name: "格式化代码" });
  const templates = page.getByRole("button", { name: "代码模板" });

  try {
    await expect(page.getByLabel("编辑器加载中")).toBeVisible();
    await expect(format).toBeDisabled();
    await expect(templates).toBeDisabled();
  } finally {
    releaseEditor();
  }

  await expect(page.locator(".cm-content")).toBeVisible();
  await expect(format).toBeEnabled();
  await expect(templates).toBeEnabled();
});

test("custom templates cannot be inserted into a different language editor", async ({
  page,
}) => {
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await page.getByRole("button", { name: "代码模板" }).click();
  const dialog = page.getByRole("dialog", { name: "代码模板" });
  await dialog.getByLabel("语言").selectOption("python3");
  await dialog.getByLabel("名称").fill("Python 模板");
  await dialog
    .getByLabel("模板代码")
    .fill("# python-template-marker\nprint(1)\n");
  await dialog.getByRole("button", { name: "保存模板" }).click();

  const row = dialog.locator("li").filter({ hasText: "Python 模板" });
  await expect(row).toBeVisible();
  await row
    .getByRole("button", { name: "插入模板 Python 模板", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText(
    "请先将编辑器切换到 Python 3",
  );
  await expect(editor).not.toContainText("python-template-marker");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "代码模板" })).toBeFocused();
});

test("custom templates insert, persist, edit and delete in the current browser", async ({
  page,
}) => {
  await page.goto("/problems/a-plus-b");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await page.getByRole("button", { name: "代码模板" }).click();
  let dialog = page.getByRole("dialog", { name: "代码模板" });
  await dialog.getByLabel("名称").fill("E2E 模板");
  await dialog
    .getByLabel("模板代码")
    .fill("// e2e-custom-template\nint main() { return 0; }\n");
  await dialog.getByRole("button", { name: "保存模板" }).click();

  let row = dialog.locator("li").filter({ hasText: "E2E 模板" });
  await expect(row).toBeVisible();
  await row
    .getByRole("button", { name: "插入模板 E2E 模板", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(editor).toContainText("e2e-custom-template");
  await expect(editor).toBeFocused();

  await page.reload();
  await expect(editor).toBeVisible();
  await page.getByRole("button", { name: "代码模板" }).click();
  dialog = page.getByRole("dialog", { name: "代码模板" });
  row = dialog.locator("li").filter({ hasText: "E2E 模板" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "编辑模板 E2E 模板" }).click();
  await dialog.getByLabel("名称").fill("E2E 模板（已编辑）");
  await dialog.getByRole("button", { name: "保存修改" }).click();

  row = dialog.locator("li").filter({ hasText: "E2E 模板（已编辑）" });
  await expect(row).toBeVisible();
  await row
    .getByRole("button", { name: "删除模板 E2E 模板（已编辑）" })
    .click();
  await dialog.getByRole("button", { name: "确认删除", exact: true }).click();
  await expect(dialog).toContainText("当前语言还没有自定义模板");

  const stored = await page.evaluate(
    (key) => localStorage.getItem(key),
    templatesKey,
  );
  expect(JSON.parse(stored ?? "[]")).toHaveLength(0);
});
