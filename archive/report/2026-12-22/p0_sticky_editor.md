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

## 同日更新 · Dev 分隔条起固定工作区（未发布 Stable）

以下只记录 Dev 新改动；上文的 `v1.0.3` Stable 实现保持不变。用户反馈原 sticky 要滚动到编辑器才生效，最终改为单实例响应式网格，避免重复渲染标题和时空限制：

- 桌面工作区占满页头以下区域，整页不滚动。标题与时空限制各渲染一次，位于首行左右两列；分隔条跨越首行和内容行。
- 左侧题面卡片在左栏独立滚动；右侧编辑器从内容行顶部起固定，时空限制始终位于其上方的固定首行。
- 编辑器卡片按剩余高度 flex 填充。极矮视口下只有编辑器区域内部滚动，时空限制和分隔条不变。
- 移动端及平板仍使用原有页头、时空限制和题面/代码 Tab，普通文档流不变。

最终验证：

- `pnpm --dir apps/web lint && typecheck && test && build && bundle:budget` 全部通过：23 个 Web 测试文件共 79 项，最重常规页 `157.8 KiB gzip`（预算 `250 KiB`）。
- `p0-sticky-editor.spec.ts` 在 Chromium/Firefox/WebKit 共 **12/12 通过**，覆盖整页不滚动、左栏滚动时右栏/分隔条/时空限制坐标不变、分栏键盘调整、420px 极矮视口及移动端布局。
- 完整三浏览器回归 **63/63 通过（4.1m）**，包括既有真实 AC、Python 提交历史、CE 日志、出题、重判工作流和 Web Vitals；合计最大 LCP `1290ms`、INP `88ms`、CLS `0.0037`，均在门禁内。
- 另一轮后端回归完成 `ALL_VERDICTS_PASS`、10/10 并发 AC 和 `490/490` 重判（687.5s；73 条实时全部 AC，最大延迟 `7.70s`，预算 `9.87s`）。该轮浏览器发现重复标题问题，随后改为单实例网格并重跑了上述全部 63 项浏览器用例。
- 临时每日配额豁免按项目约定仅用于 Dev，结束日志均确认「Dev API 已按原配置恢复并就绪」。未打标签、未部署或修改 Stable。

## Stable 发布更新 · V1.0.4

- 最终实现已通过本地标签 `v1.0.4`（提交 `ffdec55cee97a55ccf352b914f9b3b17937d01fa`）发布到本机 Stable；上文的“未发布”仅表示该阶段当时的状态。
- Stable 已通过健康检查、备份校验、admin 登录、题库与历史读取、一条真实 C++20 AC（6/6），以及 Chromium/Firefox/WebKit 的新布局验收。
- 详细记录见 `docs/RELEASE_V1_0_4.md` 与 `archive/report/2026-12-22/v1_0_4_stable_verification.md`。
