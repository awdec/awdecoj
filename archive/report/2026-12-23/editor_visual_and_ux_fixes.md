# 题目页编辑器：视觉统一与高频缺陷修复验收报告

- 日期：2026-12-23
- 分支与目录：`develop`（`/home/awdec/myoj`，本机 Dev `5173` Web / `8080` API）
- 实施计划：`archive/ToDoList/2026-12-23/editor_visual_and_ux_fixes.md`
- 前置审查报告：`archive/report/2026-12-23/editor_design_review.md`
- 前置未提交改动归档：品牌折叠 M 图标（`aaa397a`）、Lighthouse 部署与运维脚本（`427a4f4`），均未推送远程。
- 边界：仅前端 Web 与测试/文档改动；不改 API、数据库、OpenAPI 或判题链路；不部署、不触碰 Stable。

## 1. 变更内容

### 1.1 视觉统一

- **编辑器底色与 gutter 统一**：`.cm-editor`、`.cm-gutters`、激活行 gutter 统一使用 `--editor-bg`；在 `styles.css` 使用非 `@layer` 的高特异性选择器（`.cm-editor.cm-editor ...`），避免 CodeMirror 运行时注入的 oneDark `<style>` 覆盖低特异性主题规则。
- **深浅色语法高亮 AA 对比度**：
  - 浅色模式新增 `lightHighlightStyle`（`@lezer/highlight` `tags` + `HighlightStyle.define`，非 fallback，覆盖 `basicSetup` 默认低对比色 `#940` / `#e40`），并将主题 Compartment 去掉 `{ dark: true }` 硬编码（否则浅色模式会误用 oneDark 的 `&dark` 规则），改为深色用 `oneDark`、浅色用 `lightHighlightExtension`。
  - 自研 Python 高亮浅色色板调整为更高对比色值（注释 `#57606a`、字符串 `#16733f`、关键字 `#cf222e`、内建 `#0550ae`、数字 `#8a5a00`、装饰器 `#8250df`）。
- **补全菜单样式定制**：`styles.css` 定制 `.cm-tooltip-autocomplete` 圆角/边框/阴影、列表最大宽度 `min(460px, 72vw)` 与最大高度、候选项圆角与最小行高、label 省略号、`detail` 右对齐独立字色与字号、`completion-section` 分组标题分隔线；选中态使用 `--primary` 背景与 `--primary-foreground` 前景（label、matchedText、detail 同步切换），消除原先 oneDark 深灰底配深前景字几乎不可读的问题。
- **左右卡片与工具栏收敛**：
  - 桌面端左右卡片底边对齐（实测底边 `y=885` 完全对齐），左侧题面卡片独立滚动，保留 `p0-sticky-editor` 几何与内部滚动契约。
  - 工具栏单行 `flex-nowrap`，去掉左侧装饰图标块，统一右侧图标按钮为 `size-7`，字号数字变为可点击复位按钮（点击恢复 14px，`title` 提示），保留全部既有 `aria-label`。
  - 右上角时空限制卡片升级为带青蓝图标底块的圆角卡片（`10px` 中文 label + `12px` 等宽数字值），保留 `role="group" aria-label="时空限制"`。
- **移动端首屏与操作可达性**：
  - 移动端代码区高度 `clamp(220px, 34dvh, 440px)`（`sm:` 及以上略增），工具栏单行高度 ≤ 48px。
  - 底部运行/提交操作栏在移动端吸底（`sticky bottom-0`）、桌面端恢复 `lg:static`，390×844 下运行/提交按钮完整位于首屏内。
- **模板弹窗输入改进**：保留原生 `<textarea id="template-source">`（维持既有 E2E `getByLabel("模板代码").fill()` 契约），底色改为 `bg-editor`、关闭拼写检查，支持 `Tab` 键在当前选区插入 4 空格缩进并恢复光标位置。

### 1.2 高频缺陷修复

- **首页草稿卡片语言直达**：草稿卡片 `<Link>` 携带 `search={{ lang: draft.language }}`；做题页 `validateSearch` 通过 `parseLanguageParam` 仅放行 `cpp20` / `python3`（非法值忽略并回退浏览器偏好语言）。`ProblemWorkspace` 以 `problemId:userId:lang` 为 `key` 初始化 `language` state；页面内语言切换按钮仍走原 `setLanguage`，不修改 URL、不重建工作区。
- **工具栏样例运行 4 KiB 校验与后台轮询**：
  - 新增 `sample-run-utils.ts`（`isCustomInputTooLarge`、`isSampleRunBusy`，UTF-8 `TextEncoder` 字节计算 4096B 上限）。
  - 工具栏「运行样例」在自定义输入超 4 KiB 时保持可点击，点击仅打开弹窗显示超限错误，**不发送** `POST /run-samples`；弹窗内运行按钮在超限时禁用并做守卫。
  - 样例结果轮询从 `SampleRunnerDialog`（`enabled: open && needsPoll`，关弹窗即停）提升到 `ProblemWorkspace`（`queryKey: ["sample-run", id]`，600ms 间隔，`FINISHED` 停止，`activeSampleRun` 按 `id` 匹配防串旧结果）。关闭弹窗后工具栏仍显示「运行中…」直至真实判题完成，且运行期间重复点击不会重复创建 run。
- **语言包加载失败兜底与隔离**：语言扩展 effect 拆分为补全 Compartment（`[language, templates]`）与语言扩展（`[language, languageRetry, languageLoader]`）两个独立重配；语言 chunk 加载失败时显示非阻断提示条「语法高亮加载失败，仍可正常编辑与格式化」和重试按钮，重试重新加载且不影响纯文本编辑与格式化；`templates` 引用变化不再触发语言包重新加载。挂载即 `onReadyChange(true)` 的懒加载契约保持不变。
- **管理端 `Ctrl/⌘+S` 不静默改写标程**：`Mod-s` 仅在传入 `onSaveShortcut` 时执行 `formatAndSave`，否则仅拦截浏览器默认行为（`return true`），不加载 WASM、不改文档；管理端 `solution-editor` 等未绑定保存回调的场景不再被静默格式化。
- **草稿 `pagehide` 兜底落盘**：`pagehide` 监听在草稿开启时立即使用 `sourceRef` / `languageRef` 同步写入 localStorage，覆盖 350ms 防抖窗口内刷新/关闭页面的丢稿场景。
- **分栏拖拽事件清理与落盘**：`pointermove` 仅更新内存状态并记录最新比例，`pointerup` / `pointercancel` 及组件卸载统一清理全局监听，并在结束时一次性 `saveSplitRatio` 持久化。
- **移动端切 Tab 保留编辑器状态**：首次进入代码 Tab 前 `renderCode=false` 不挂载 CodeMirror（不破坏题库首屏懒加载红线）；挂载后切换「题面与样例 / 代码与提交」仅加 `hidden` 隐藏而非卸载，撤销历史、光标与语言扩展全部保留。

### 1.3 顺带修复的前置提交遗留 E2E 断言

- `aaa397a` 将导航 Logo 换成正方形 `modern-m.svg`（viewBox `1254×1254`、无显式宽高属性，浏览器默认固有尺寸 `150px`）后，`tests/e2e/r0-home-and-palette.spec.ts` 仍断言旧横幅 Logo 的 `naturalWidth === 640`，导致 Chromium 首页用例失败。本次将该断言改为轮询检查 `naturalWidth > 0`，验证图标真实解码成功且不绑定特定固有像素宽度。

### 1.4 依赖说明

- `@lezer/highlight@^1.2.5`（MIT，CodeMirror 官方标签定义包，维护活跃）：原本已由 `@codemirror/language` 在 `pnpm-lock.yaml` 锁定为 `1.2.5`，本次仅提升为 `apps/web` 显式依赖；仅 tree-shake 引入标签常量，构建产物 `code-editor` chunk 增量极小，首屏与常规页面 bundle 预算不变。

## 2. 实测数据（Dev 5173 联机）

### 2.1 语法高亮对比度（canvas 像素取色，sRGB WCAG 对称公式）

| 模式 | 语言     | 全行 span 最小对比度 | 是否 ≥ 4.5:1 |
| ---- | -------- | -------------------: | ------------ |
| 深色 | C++20    |                 5.47 | 通过         |
| 深色 | Python 3 |                 5.28 | 通过         |
| 浅色 | C++20    |                 5.09 | 通过         |
| 浅色 | Python 3 |                 4.98 | 通过         |

- 深色模式 `.cm-gutters` 与 `.cm-editor` 像素背景一致；补全菜单选中项背景为 `var(--primary)`，label 与 detail 颜色均为 `var(--primary-foreground)`，清晰可读。
- 桌面端（1440×900）左右卡片底边实测均为 `y=885`（误差 0px）。
- 移动端（390×844）：未切代码 Tab 时 `.cm-editor` 数量为 0；切到代码 Tab 后工具栏单行，运行/提交按钮底边约 `y=736`（在首屏 `844px` 内）。

### 2.2 包体积与构建

- `make dev-check`（Node `v24.22.3`）：退出码 0，包含 contract-check、Web lint / format:check / typecheck / Vitest 单测 / 生产构建 / bundle:budget，以及 Go vet / test / build 全部通过。
- 首屏 entry graph：`150.0 KiB gzip`；最重常规页面 `admin.problems._id`：`158.1 KiB gzip`（预算 `250 KiB`），`BUNDLE_BUDGET_OK`。
- `src/routeTree.gen.ts` 无 diff（仅 `validateSearch` 运行时逻辑，未改路由结构）。

## 3. 自动化测试结果

- **Vitest 单测**：30 个测试文件 / 126 项全部通过。新增/扩充：
  - `code-editor.test.tsx`：无保存回调时 `Ctrl+S` 拦截且不格式化/不改文档；语言 loader 首次失败显示重试、点击后第二次成功恢复；`templates` 引用变化不重调 loader。
  - `python-language.test.ts`：装饰类正确挂载；`:` 行 Enter 缩进 4 空格、普通行保持原缩进。
  - `preferences.test.ts`：`parseLanguageParam` 接受 `cpp20`/`python3`、拒绝非法类型与值。
  - `sample-run-utils.test.ts`：4 KiB UTF-8 边界（`'汉'.repeat(1365)` 通过、`1366` 超限、samples 模式不限）与 `isSampleRunBusy` 各状态组合。
- **Chromium 定向 E2E**：`editor-enhancements.spec.ts`（12 项，含真实 clang-format / Ruff WASM 格式化、格式化锁与真实 AC 提交）+ `p0-sticky-editor.spec.ts`（4 项）+ 新增 `editor-visual-and-behavior.spec.ts`（5 项）共 **21/21 通过**。新用例只产生真实后端样例运行（控制 2 次 POST 避免触发每分钟 5 次限流，不 Mock verdict）。
- **三浏览器全量 E2E**（chromium / firefox / webkit，共 123 项）：
  - 第一轮运行发现 Firefox 全部页面空白（`/@vite/client` 报 `NS_ERROR_CORRUPTED_CONTENT`、MIME 为空）。根因是执行环境注入了 `HTTP_PROXY=http://127.0.0.1:43293`，Chromium 默认绕过本机回环代理而 Firefox 直接走了该 HTTP 代理。清除代理环境变量并显式设置 `NO_PROXY=localhost,127.0.0.1` 后，Firefox 登录页正常渲染（非产品代码问题）。
  - 第二轮（去除代理变量重跑全量 123 项，7.7 分钟）：**122 通过 / 1 失败**。Chromium 41/41 通过、Firefox 41/41 通过、WebKit 40/41 通过；`r0-home-and-palette` 修正断言后三个浏览器全部通过。三组三浏览器 Core Web Vitals 均达预算（LCP 216–746ms ≤ 2500ms、INP 40–72ms ≤ 200ms、CLS 0–0.0036 ≤ 0.1）。
  - 唯一失败项为 WebKit `editor-enhancements.spec.ts` 自定义模板测试：输入 `ios::` 后补全菜单已打开，但 Playwright 第一次点击候选项在列表异步重绘时被吞掉，文档停留在 `"ios::"`、弹窗保持打开。该用例单独重跑 3/3 通过；随后在测试辅助函数 `acceptTypedCompletion` 中增加有界点击重试（仅在弹窗仍打开且 3s 内未插入文本时重试，最终断言不放宽），重跑三浏览器 `editor-enhancements.spec.ts` **36/36 通过**。

## 4. Dev 数据清理与环境状态

- E2E 完成后对 Dev 执行了冗余数据清理：题目 9→9，P1001 提交 99→99，总提交 114→114，用户 1→1，清理旧测试缓存目录 5 个，孤立对象文件 0 个。
- 说明：当前容器/执行命名空间无法连接宿主机的 `systemd --user` 总线（`systemctl --user show-environment` 报 `ENODATA`），而 `local_env.py` 的 `prune()` 本身只调用 docker compose、psql 与文件清理，因此直接调用同脚本的 `Local(Path.cwd(), "dev").prune()` 完成同一清理逻辑，未重启任何服务，未触碰 Stable。
- 清理后 Dev API 直连 `8080/api/v1/readyz` 与 Web 代理 `5173/api/v1/readyz` 均返回 `{"database":"up","status":"ok"}`，运行中的 Dev API 未设置任何测试配额豁免环境变量。

## 5. 已知边界与未做事项

- 浏览器内 clang-format / Ruff WASM 格式化仍在主线程执行，首次加载有 ~2.6–2.7 MiB WASM 网络成本，且暂无端到端超时熔断；格式化期间已锁定提交/运行并支持失败后重试。
- `Ctrl/⌘+K` 仍优先被全局命令面板使用，未在编辑器内抢占为编译/运行快捷键。
- 模板输入仍采用原生 textarea 增强 Tab 缩进，未升级为内嵌 CodeMirror，避免破坏 `.fill()` 测试契约并控制首屏与弹窗复杂度。
- 未推送远程分支，未部署或修改 Stable。
- 根目录 `generated_images/`（4 张无代码引用的 UUID 命名原图，约 2.9 MB）保持未跟踪，未纳入提交。
