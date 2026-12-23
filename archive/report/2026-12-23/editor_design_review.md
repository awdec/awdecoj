# 题目页代码编辑器现状阅读与设计分析报告

- 日期：2026-12-23
- 分支：`workbuddy/develop-4a2d5f0f`（HEAD `dbd406a`，package 版本 `1.0.6`）
- 范围：只读分析 + 本机 Dev（`http://127.0.0.1:5173`）页面实测截图与几何/颜色测量；未修改业务代码、未触碰 Stable。

## 1. 当前实现概览

当前编辑器定位为**面向算法竞赛、按需懒加载、本机优先的轻量 CodeMirror 6 方案**，最近一轮功能在 `e63ea27`（补全/格式化/模板）和 `c0201f0`（前缀补全 + 提示词模板重构、工具栏图标化）落地，并已通过同版本 REVISION 部署到 Stable。

### 代码结构

| 模块            | 文件                                              | 职责                                                                                                                          |
| --------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 页面工作区      | `apps/web/src/routes/problems.$slug.tsx`          | 双栏 grid、桌面整页不滚动、分栏拖拽、语言/草稿状态、提交与样例运行编排、移动端 Tab                                            |
| 编辑器面板      | `apps/web/src/features/editor/editor-panel.tsx`   | 顶栏（语言切换、模板、格式化、字号、重置）、懒加载 `CodeEditor`、状态栏、底部运行/提交按钮                                    |
| CodeMirror 封装 | `apps/web/src/features/editor/code-editor.tsx`    | 原生 `EditorView`、主题/语言/补全/ARIA Compartment、`Mod-s` 格式化保存、`Mod-Enter` 提交、格式化并发与竞态控制                |
| 补全            | `apps/web/src/features/editor/completions.ts`     | C++/Python 竞赛词表前缀匹配（区分大小写 `startsWith`）+ 自定义模板提示词补全（`label=提示词, displayLabel=名称, apply=原文`） |
| Python 支持     | `apps/web/src/features/editor/python-language.ts` | 自研可见区正则 Decoration 高亮 + Enter 冒号缩进（非 Lezer 完整语法树）                                                        |
| C++ 支持        | `@codemirror/lang-cpp`                            | 官方 Lezer 语言包，动态 import                                                                                                |
| WASM 格式化     | `apps/web/src/features/editor/formatter.ts`       | clang-format WASM（约 2.7 MiB raw）与 Ruff WASM（约 2.6 MiB raw），首次主动格式化时懒加载，主线程执行、无超时                 |
| 草稿与偏好      | `draft.ts` / `preferences.ts`                     | `localStorage` 按 `(userId, slug, language)` 存草稿；字号 12–20（默认 14）、分栏 32–68（默认 50）                             |
| 自定义模板      | `templates.ts` / `template-dialog.tsx`            | 按用户隔离存 localStorage（上限 50 个、单代码 64 KiB），弹窗 CRUD + 提示词触发插入                                            |

### 懒加载与测试现状

- 四层分包：路由自动分包 → `editor-panel.tsx` `React.lazy(code-editor)` → 动态语言包 → 动态 WASM 格式化器。
- 单测覆盖较好：`code-editor`、`completions`、`templates`、`draft`、`preferences` 等（近期报告 118/118）；**缺直接测试**的模块：`python-language.ts` 高亮/缩进、`editor-panel.tsx`、`template-dialog.tsx`、真实 WASM 单测（现有单测 mock 了 formatter）。
- E2E：`tests/e2e/editor-enhancements.spec.ts`（12 用例）、`p0-sticky-editor.spec.ts`（固定工作区 4 用例）、`d4-journey.spec.ts`。E2E 跑在 Vite dev server，CI 不跑 Playwright。
- 体积：近期报告常规页约 `157.7 KiB gzip`（预算 250 KiB），编辑器 chunk 约 `132.37 KiB gzip`。预算脚本只看 `index.html` 直接引用，并将 `problems._slug-*.js` 整段排除在 250 KiB 大小检查之外。

## 2. 实机视觉与布局审查（Dev 实测）

实测页面：`/problems/a-plus-b`，1440×900（深/浅）、1280×600（深）、390×844（移动）及补全弹窗、模板弹窗截图。

### 2.1 视觉问题（按明显程度排序）

1. **深色模式编辑器底色与卡片/工具栏严重割裂**
   - 深色下 `.cm-editor` 实际计算背景为 `rgb(40, 44, 52)`（oneDark 的 `#282c34`），而外层 `bg-editor` 为 `--editor-bg: oklch(0.145 0.02 258)`（深藏蓝），卡片为 `oklch(0.205 0.02 258)`。
   - 原因：`code-editor.tsx:21-64` 自定义 `editorTheme` 把背景写成 `transparent`，但 oneDark 的主题类与自定义主题类同为单类选择器，样式注入顺序导致 oneDark 背景生效；同时 gutter 设为透明，形成一整块偏灰的矩形嵌在藏蓝卡片里。
   - 连带影响：oneDark 注释色 `rgb(125,135,153)` 在 `#282c34` 上对比度仅 **3.86:1**（低于 WCAG AA 4.5）；若底色统一回深藏蓝 `--editor-bg`，注释对比度可随之提升到约 5:1。

2. **左右两张卡片底部不齐**
   - 1440×900 下左侧 section 边界为 `175 → 885`（高 710），但内部 `<Card>` 实际高度只有 631（底部 `806`）；右侧卡片为 `175 → 885`。左侧短题面下方露出 79px 页面背景，像卡片少了一截。
   - 根因：`problems.$slug.tsx:460-517` 的 section 有 `lg:h-full lg:overflow-y-auto`，但内部 `Card` 没有 `h-full`/`flex-col`，滚动挂在 section 而不是卡片内容区。

3. **浅色系部分语法 token 对比度不足、色调偏散**
   - 实测浅色 C++ 背景约 `oklch(0.975 0.005 250)`：预处理/宏橙红 `rgb(238,68,0)` 对比度 **3.62:1**，另一绿色 token `rgb(0,136,85)` 为 **4.25:1**；Python 自研色板 keyword `rgb(215,58,73)` 为 **4.30:1**、string `rgb(34,134,58)` 为 **4.35:1**。
   - 浅色的 `bg-editor`（微蓝灰）与白色卡片、白工具栏也有轻微色温跳变。

4. **移动端工具栏折行，运行/提交按钮掉出首屏**
   - 390×844 下工具栏折成两行（第一行语言切换，第二行 5 个图标按钮），固定 `h-[400px]` 编辑器 + 状态栏把「运行样例 / 提交代码」完全推到首屏之外。
   - 移动端从题面切到代码 Tab 后无法一眼看到主操作按钮；同时条件渲染 `showStatement / showCode`（`problems.$slug.tsx:400-401, 459, 552`）会在每次切换或窗口跨 1024px 断点时**销毁重建 EditorView**，丢失 CodeMirror 撤销栈、光标与内部滚动位置。

5. **右上方「时空限制」区与右侧首行空间利用松散**
   - 右上首行只有时间/内存两个小卡片左对齐排列，右侧大片留空；编辑器工具栏图标（模板、魔棒、减号、14px、加号、旋转重置）全靠 Tooltip 猜含义，14px 用裸文本夹在 `-`/`+` 之间，辨识度一般。

6. **补全菜单样式只有基础主题覆盖**
   - 当前仅定制了 tooltip 背景、边框和文字色，未定制 `.cm-tooltip.autocomplete` 的列表宽度、item 高度、选中态、`cm-completionDetail`（说明文字与候选名同行拥挤）、section 标题、图标列和滚动条。实测 `ios::` 单候选时菜单紧贴代码行，说明长文本和候选名挤在一行。

7. **模板弹窗源码框仍是原生 `<textarea>`**
   - 纯文本 textarea 无行号/高亮，按 `Tab` 会切走焦点而不是缩进；提示词、名称、语言三列并排导致单框偏窄（提示词示例 `dsu、fastio、ios::` 较长）。

### 2.2 功能与健壮性缺口（静态审查 + 代码核对）

1. **首页草稿卡片语言不一致**：`routes/index.tsx` 草稿卡展示某语言草稿，但链接只带 `slug`；做题页初始语言取全局 `loadPreferredLanguage()`，可能点 Python 草稿卡却打开 C++。
2. **工具栏「运行样例」绕过 4 KiB 自定义输入校验**：弹窗内「自定义输入」超过 4 KiB 后关闭弹窗，再点底部工具栏运行样例，会直接把超限 `customInput` 发给后端返回 400；且 `runningSamples` 只取 `sampleRunMutation.isPending`（POST 创建阶段），不覆盖样例运行中的轮询阶段。
3. **语言 chunk 加载无失败兜底且 ready 过早**：`code-editor.tsx:353` 在语言扩展尚未加载完成时就 `onReadyChange(true)`；`loadLanguageExtension(...).then(...)`（374 行）没有 `.catch`，网络失败会静默退回无语言高亮。effect 依赖 `[language, templates]`，模板数组引用变化也会触发一次语言包重配。
4. **管理端复用 `CodeEditor` 时 Ctrl+S 行为突兀**：`solution-verifier.tsx` 不传 `onSaveShortcut`/`onFormatStatusChange`，但 `Mod-s` 无条件绑定 `formatAndSave`，会静默加载 WASM 并全文替换代码且无状态提示。
5. **格式化全文替换 & 外部 value 同步全文替换**：`code-editor.tsx:238-244`、`415-426` 使用 `from: 0, to: current.length`，光标位置与大步撤销粒度体验一般；格式化在主线程同步执行且无超时。
6. **其他已知小边界**：
   - `Ctrl/Cmd+K` 被全局命令面板拦截，编辑器内无法使用 CodeMirror 原生 `Ctrl+K` 和弦。
   - 草稿自动保存 350ms 防抖，无 `pagehide` flush，直接关标签页理论上可能丢最后几百毫秒输入。
   - 模板与草稿无跨标签页 `storage` 事件同步；公用设备模式只关草稿，不关全局语言偏好保存。
   - Python 自研正则高亮在多行字符串跨可见区、复杂转义下可能着色不准；Enter 缩进不支持括号续行/退格回退（如 `if x:` 后回车缩进，再输入 `return` 后删行等场景无 dedent 规则）。
   - 分隔条拖拽未监听 `pointercancel` / 卸载清理，每次 `pointermove` 同步写 localStorage。

## 3. 后续可推进的设计方向（供选择）

### 方向 A：编辑器视觉统一与信息架构收敛（纯前端，低风险，建议优先）

- 统一深色 `.cm-editor` 底色为 `var(--editor-bg)`（显式声明而非依赖 transparent 覆盖），让 gutter、代码区、工具栏和状态栏融成同一张卡片；微调深色/浅色 syntax highlight 色板，保证所有 token ≥ 4.5:1。
- 左卡片改为 `h-full flex-col`、滚动收敛到 `CardContent`，左右卡片上下边缘严格对齐。
- 重构编辑器工具栏与首行：把时空限制与编辑器标题/语言切换放在同一层级，工具栏图标加分组/文字或更清晰的选中态，字号显示做成可点击复位的胶囊；移动端压缩工具栏高度（单行横向滚动或合并「更多」菜单），并缩短移动端编辑器默认高度使「运行/提交」按钮进入首屏（或底部操作栏 sticky）。
- 定制补全菜单 CSS（宽度、最大高度、行高、`detail` 右对齐/次行显示、选中态、section 分组样式）。
- 移动端切 Tab 不卸载编辑器（保留挂载并用 `hidden` 隐藏，或缓存 undo/cursor 状态）。

### 方向 B：编辑体验能力升级（竞赛手感）

- 使用官方 `@codemirror/lang-python`（Lezer Python 语法树，需评估包体积与许可，MIT）替换自研正则高亮，获得正确高亮与括号缩进基础。
- 编辑器偏好设置弹层：自动换行开关、Tab 宽度（2/4）、字号滑块、缩进参考线、括号匹配/闭合增强、一键格式化开关。
- 模板体验：模板代码框升级为内嵌懒加载 CodeEditor；提供「插入到光标处」可选动作；模板补全展开时保留缩进/支持占位符（需重新评估之前被放弃的 snippet 方案，或仅对自定义模板开放 `${cursor}` 单光标插入位置）。
- 格式化 Web Worker 化或超时保护、细粒度 diff 应用格式化结果（CodeMirror `changeByRange` / diff 保留光标与选区）。

### 方向 C：顺手修复的功能缺陷（建议与 A 一起做）

- 首页草稿链接携带语言参数（如 `?lang=python3`）并在做题页优先采用。
- 工具栏运行样例补齐 4 KiB 输入校验与完整运行中状态（对齐弹窗 `busy`），或让工具栏「运行样例」统一打开/聚焦样例弹窗。
- 语言 chunk 加载 `.catch` 与错误提示、ready 信号推迟到语言扩展就绪；模板变化只重配补全 Compartment，不重载语言包。
- 管理端未传 `onSaveShortcut` 时 `Mod-s` 不触发格式化（返回 false 或走显式 prop 开关）。

## 4. 工程与双环境注意事项

- 当前 worktree `/home/awdec/WorkBuddy/Worktrees/myoj/develop-4a2d5f0f` **未执行 `make env-init`**，直接运行 `make dev-status` 会报「请先在本机运行 make env-init」，因为手册中运行时目录按相对路径 `../myoj-runtime` 解析。
- 本机正在运行的 Dev（5173 Web / 8080 API 均健康，`version=1.0.6`）服务工作目录是主开发目录 **`/home/awdec/myoj`**（分支 `develop`，HEAD 同为 `dbd406a`），其 Vite 热更新监听的是 `/home/awdec/myoj` 下的文件，**不是当前 WorkBuddy worktree**。
- `/home/awdec/myoj` 当前有一批未提交改动，但都是品牌 Logo/favicon、登录页 Logo 及 Lighthouse 部署脚本/测试，**不涉及编辑器相关文件**，两边编辑器源码目前完全一致。
- 因此后续真正动代码时，需要先明确工作落点（例如在 `/home/awdec/myoj` 开发以直接热更新到 Dev 5173，或在当前 worktree 修改后同步/启动独立端口预览），并避免覆盖 `/home/awdec/myoj` 未提交的品牌与部署脚本改动；任何验收只针对 Dev，未经授权不部署 Stable。
