# P0 做题页编辑器列吸附（sticky）改造记录

日期：2026-12-22
范围：`apps/web/src/routes/problems.$slug.tsx`、`apps/web/src/features/editor/editor-panel.tsx`
验证环境：仅 Dev（http://127.0.0.1:5173），未触碰 Stable。

## 需求

做题页左右两卡片（题面 / 编辑器）：滚动页面时左侧题面随页面正常滚动，右侧编辑器列吸附在页头下方保持可见。

## 实现

1. `problems.$slug.tsx`：右侧 `section[aria-label="代码与提交"]` 增加 `lg:sticky lg:top-20`。
   - 页头高 64px（`h-16 sticky top-0`），`top-20`=80px，留出 16px 间距。
   - 网格容器已有 `items-start`，sticky 元素的包含块为 grid area（行高由较高的题面列决定），吸附行程充足；无 overflow 祖先，sticky 未受阻断。
   - 仅桌面端（≥1024px）生效，移动端 Tab 逻辑不变。
2. `editor-panel.tsx`：代码区高度增加 `lg:h-[clamp(20rem,calc(100dvh-17rem),30rem)]`。
   - 视口 ≥752px 时与原逻辑一致（480px）；矮视口下代码区收缩，保证吸附时底部「提交代码」按钮完整可见（实测 600px 视口：卡片 508px + 顶偏移 80px = 588px ≤ 600px）。
   - CodeMirror 以 `h-full` 填充父容器，高度自适应无需改动。
3. 页面底部提示文案同步说明新滚动行为；`tests/e2e/README.md` 覆盖范围增加对应条目。

## 验证

- `pnpm --dir apps/web lint && typecheck && test`：79 个单元测试全部通过。
- `pnpm --dir apps/web build && bundle:budget`：通过，最重页面 157.7 KiB < 250 KiB 门禁。
- 新增 `tests/e2e/p0-sticky-editor.spec.ts`（Chromium/Firefox/WebKit 全部通过，6/6）：
  - 桌面 1280×600：编辑器列 computed position 为 `sticky`，题面列为 `static`；按实际几何自适应取样两点滚动，编辑器列两次均吸附在 y=80（±2px），题面列随页面上移；吸附状态下「提交代码」按钮完整位于视口内。
  - 移动 390×844：代码 Tab 内编辑器列保持 `static` 普通文档流。

## 备注

- 左侧切到「我的提交」且列表较短时，行高由编辑器列决定，吸附行程为 0，编辑器随页面正常滚动——属预期的降级行为。
- 极矮视口（<约 590px 高）下卡片可能轻微超出视口，属已知边界，未处理。
- 未提交 Stable 部署；发布需按流程另行授权。
