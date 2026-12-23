# 题目页编辑器：视觉统一与高频缺陷修复计划

- 日期：2026-12-23
- 工作目录：`/home/awdec/myoj`（`develop` 分支，当前本机 Dev 5173 热更新目录）
- 范围：仅前端 Web 改动与本机 Dev 验证；不改后端 API、OpenAPI、数据库迁移或判题链路，不部署 Stable，不推送远程。

## 1. 视觉统一验收标准

1. **深色编辑器底色统一**：`.cm-editor` 计算背景色等于 `var(--editor-bg)`，不再被 oneDark 默认 `#282c34` 覆盖；gutter 与代码区底色一致，工具栏/状态栏与代码区过渡自然。深色注释对比度 ≥ 4.5:1。
2. **浅色高亮对比度**：使用基于 `@lezer/highlight` `tags` 的自定义浅色 `HighlightStyle` 替代默认低对比色（原注释 `#940`、特殊字符串 `#e40`），实测浅色普通正文、注释、关键字、字符串、数字、类型、宏/预处理等 token 在编辑器背景上对比度均 ≥ 4.5:1，并与品牌青蓝/紫/青绿色调协调。
3. **补全菜单样式**：定制 `.cm-tooltip-autocomplete` 宽度/最大高度/圆角/内边距、候选行高与悬浮圆角、选中态（使用 primary 配色且 label/detail 均清晰可读）、右侧或次行 `detail` 样式、分组标题样式，消除 label 与 detail 挤在一行无间距的问题。
4. **左右卡片上下对齐**：1440×900 下左侧短题面卡片与右侧编辑器卡片底边对齐（误差 ≤ 2px），左侧长题面仍在 section 内部滚动，不破坏 `p0-sticky-editor.spec.ts` 对 `overflowY=auto`、滚动位移与固定几何的断言。
5. **顶栏与右上首行收敛**：编辑器工具栏单行不换行（`flex-nowrap`），语言分段控件与右侧操作按钮层级清晰；保留所有既有 aria-label（`选择编程语言`、`代码模板`、`格式化代码`、`减小字号`、`增大字号`、`重置代码`）与快捷键。移动端 `390×844` 下工具栏单行，「运行样例」「提交代码」按钮在代码 Tab 首屏内可见（或吸底可见，boundingBox bottom ≤ viewport height）。
6. **移动端编辑器状态保持**：首次打开代码 Tab 前不挂载 CodeMirror（保持懒加载红线）；一旦挂载后，在移动端切换「题面与样例」再切回「代码与提交」时不销毁 EditorView（隐藏而非卸载），撤销栈与光标保持不丢失。

## 2. 高频功能缺陷修复验收标准

1. **首页草稿语言导航**：首页「继续未完草稿」卡片链接携带 `?lang=<language>`；做题页支持合法 `lang` search 参数（仅 `cpp20` / `python3`，非法值回退全局偏好语言），使从某语言草稿卡进入时打开对应语言草稿。已有语言切换按钮正常切换语言。
2. **工具栏样例运行校验与运行状态**：
   - 自定义输入超过 4 KiB 时，点击底部工具栏「运行样例」只打开样例弹窗提示用户修改，**不发送** `POST /run-samples` 请求；弹窗内运行按钮在超限时同样禁用。
   - 将样例运行状态轮询提升到 `ProblemWorkspace`（不再依赖弹窗 `open`），使工具栏 `runningSamples` 覆盖 POST 创建中与后端运行中（`PENDING`/`RUNNING`）阶段，关闭弹窗后轮询继续且结果更新到工作区；运行期间重复点击不会重复创建 run。
3. **语言 chunk 加载健壮性**：`loadLanguageExtension(language)` 增加失败捕获与重试机制；语言包加载失败时在编辑器内显示非阻断提示与「重试语言组件」按钮，不阻断纯文本编辑与格式化。语言扩展仅在 `[language, retryCount]` 变化时重配，`templates` 变化只重配补全 Compartment。保留 `CodeEditor` 挂载即 `onReadyChange(true)` 的既有懒加载语义（既有单测与 E2E 依赖）。
4. **管理端 `Ctrl/⌘+S` 不静默格式化**：`CodeEditor` 仅在传入 `onSaveShortcut` 时执行 `formatAndSave`；未传入时 `Mod-s` 拦截默认行为（`return true`，不弹浏览器另存对话框）且不加载 WASM、不替换代码。工具栏显式点击格式化按钮仍可通过句柄执行格式化。
5. **草稿关闭页面兜底保存**：监听 `pagehide` 事件，在草稿开启时立即同步保存当前 `sourceRef` / `languageRef` 草稿，覆盖 350ms 防抖窗口内直接刷新/关闭标签页的场景。
6. **分隔条拖拽清理**：拖拽监听补充 `pointercancel` 与组件卸载清理，拖拽过程仅更新内存状态，结束时一次性写入 localStorage（键盘调整仍立即持久化）。

## 3. 模板弹窗小改进（同主题内）

- 保持 `getByLabel("模板代码")` 可定位与 `.fill()` 可用（测试断言契约）；代码输入框增加 Tab 缩进支持（或复用懒加载 `CodeEditor` 并通过单测/E2E 验证 `.fill()` 与保存流程全部通过）。若复用 `CodeEditor` 导致 Playwright `.fill()` 在 contenteditable 上兼容性问题，则退回原生 textarea 增强版（支持 Tab 插入 4 空格缩进、`Ctrl/Cmd+Enter` 换行行为不变、使用 `bg-editor` 主题底色统一视觉）。优先选择稳定低风险的 **Tab 缩进增强 + `bg-editor` 视觉统一**，不在本轮冒险替换测试契约。

## 4. 依赖说明

- `@lezer/highlight` `^1.2.5`：CodeMirror 官方语法标签定义包，MIT 许可证，仓库锁文件已通过 `@codemirror/language` 间接锁定 `1.2.5`，本次仅提升为 `apps/web` 显式依赖，不引入新外部包；打包后仅 tree-shake 引用的标签常量，增量 < 2 KiB gzip。

## 5. 测试与验证计划

1. 先写/改单元测试：
   - `code-editor.test.tsx`：未传 `onSaveShortcut` 时 Ctrl+S 不调用 `formatSource`、不触发 change、阻止默认行为；传入时正常格式化保存；语言包加载失败出现提示、点击重试后恢复（mock 动态模块失败或使用可注入 loader）。
   - 新增 `python-language.test.ts`（轻量单测）：Python 注释/字符串/关键字/数字装饰与 `:` 后 Enter 增加 4 空格缩进、普通行保持缩进、选区非空时走默认行为。
   - 新增纯函数单测或组件单测：语言参数解析 `resolveInitialLanguage(searchLang, fallback)`、`customInputTooLarge` 判断（若提取纯函数）。
2. 更新/新增 Playwright E2E：
   - 首页草稿卡链接携带语言并打开对应语言草稿。
   - 工具栏自定义输入 > 4 KiB 不发出 run-samples POST；关闭弹窗后轮询继续，运行期间工具栏按钮禁用并在完成后恢复。
   - 深色编辑器背景与 `bg-editor` 一致、左右卡片底边对齐、语法 token 对比度抽样 ≥ 4.5、移动端 390×844 提交按钮首屏内可见、移动端切 Tab 后 undo 与光标保持。
   - 保留并运行既有 `editor-enhancements.spec.ts`、`p0-sticky-editor.spec.ts`、`d4-journey.spec.ts`、`brand.spec.ts`。
3. 执行 Web 门禁：`pnpm --dir apps/web format:check && pnpm --dir apps/web lint && pnpm --dir apps/web typecheck && pnpm --dir apps/web test && pnpm --dir apps/web build && pnpm --dir apps/web bundle:budget`。
4. 执行 `make dev-check`（从 `/home/awdec/myoj`）与三浏览器定向 E2E；涉及提交/样例链路不豁免 Stable 配额、仅使用 Dev。
5. 实机截图深浅色桌面、矮屏、移动端复核视觉，写 `archive/report/2026-12-23/editor_visual_and_ux_fixes.md`，按逻辑小步提交。
