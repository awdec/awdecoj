# B2 设计系统与组件库（W1 / L10 补齐）

- 日期：2026-11-21
- 对应：[分批落地计划 §5 B2](../../../docs/frontend-modernization-batches.md) 交付物「设计系统包、组件清单与文档、Storybook、组件测试与 axe 报告、视觉回归基线」
- 目录：`src/web/frontend/src/components/{ui,feedback,data,motion}/`、`src/layouts/`、`src/styles/components.css`
- 单一事实源：`src/lib/componentManifest.ts`（清单、分组、职责、可访问性要点；组件测试会校验文件存在与 Storybook 覆盖）

---

## 1. 范围与硬约束

| 项 | 约定 |
|---|---|
| 作用域 | 全部样式限定在 `.oj-v2`（`styles/tokens.css` + `components.css`），不使用全局强制覆盖，不覆盖 Semantic UI |
| 视觉事实来源 | 只消费 `--oj-*` 语义令牌；`components.css` 中**无任何十六进制语义色**，间距/圆角/阴影/字号/层级/动效时长全部 `var(--oj-*)` |
| 主题 | 浅/深/高对比焦点用同一套语义名，只换映射值（`tokens.css` 的 media query）；暗色不是整页反色 |
| 判题语义 | AC/WA/CE/TLE/MLE/RE/Pending 等同时有**文字 + 图标**，颜色只作辅助；`lib/verdicts.ts` 提供 0–17 全映射与图例 |
| 线上影响 | B2 不接管任何线上页面；组件库**不进入 Vite 三入口产物**，只由 Storybook、组件测试与后续页面批次消费 |
| 公共壳 | 不修改 `theme/header.php` / `footer.php` / `css.php` / `js.php`；D6 的 session iframe 与 `#csrf` 注入、D7 的后台全局脚本均保持原样 |

## 2. 组件清单（22 个）

### 2.1 `ui/` · 基础与数据展示（8）

| 组件 | 职责 | 可访问性要点 |
|---|---|---|
| `Button` | 主/次/幽灵/危险四变体、三档尺寸、loading | 原生 `button`；`disabled`、`aria-busy` |
| `IconButton` | 纯图标按钮 | `aria-label` 必填；`aria-pressed` 支持切换态 |
| `Field` | 标签 + 输入 + 提示 + 错误 | `label[for]`、`aria-describedby`、`aria-invalid`、错误 `role=alert` |
| `Select` | 选项下拉（可禁用单项） | 原生 `select` + `label[for]` + hint 关联 |
| `Tabs` | 标签页与面板 | `tablist/tab/tabpanel`、方向键 / Home / End、roving tabindex |
| `Tooltip` | 悬浮与聚焦说明 | 触发器可键盘聚焦；描述元素常驻 DOM（`v-show`），避免 `aria-describedby` 悬空 |
| `Pagination` | 分页导航 | `nav[aria-label]`、`aria-current=page`、省略号不可聚焦 |
| `DataTable` | 语义表格 + 窄屏横向滚动 | `caption`、`th[scope=col]`、空态有可读文本 |

### 2.2 `feedback/` · 反馈与状态（7）

| 组件 | 职责 | 可访问性要点 |
|---|---|---|
| `Dialog` | 模态对话框 | `role=dialog`、`aria-modal`、`aria-labelledby`、焦点陷阱 / Tab 循环 / Esc / 焦点归还 |
| `Drawer` | 右侧抽屉 | 同上（复用 `lib/focusTrap.ts`） |
| `Toast` | 短时反馈，可关闭 | `role=status` + `aria-live=polite`；关闭按钮有可读名称；不自动抢焦点、不自带定时器 |
| `LiveRegion` | 屏幕阅读器播报 | `aria-live` 可配 polite/assertive、`aria-atomic`，视觉等价文本常驻 |
| `Skeleton` | 加载占位结构 | `aria-busy`；装饰块 `aria-hidden`；等价加载文案 `oj-sr-only` |
| `Empty` | 空状态与操作入口 | 标题语义 + 真实可聚焦控件 |
| `ErrorState` | 错误态与重试 | `role=alert`、可读错误文案、可聚焦重试按钮 |

### 2.3 `data/` · 判题语义（5）

| 组件 | 职责 | 可访问性要点 |
|---|---|---|
| `JudgeVerdictBadge` | 结果码 0–17 语义徽章 | 文字 + 图标 + tone 三重表达；越界码走 `UNKNOWN_VERDICT` 兜底 |
| `ProblemStatusIcon` | 题目 AC / 尝试 / 未做 | 图标 + 文字标签，非仅颜色或形状 |
| `SubmissionMetrics` | 时间 / 内存 / 分数 | 等宽 `tabular-nums` 避免数值更新 CLS；缺值显示 `—` |
| `ContestCountdown` | 比赛倒计时 | 定长等宽文本、只更新文本节点；不逐秒 `aria-live`；隐藏页暂停、卸载清理 |
| `PenaltyText` | ACM 罚时 | 纯文本、可复制，不用颜色暗示 |

### 2.4 `motion/` 与 `layouts/`（2）

| 组件 | 职责 | 可访问性要点 |
|---|---|---|
| `MotionProvider` | 动效降级上下文与站内偏好三态 | 系统 `prefers-reduced-motion` + 站内偏好任一开启即降级；结果写入 `.oj-v2[data-oj-reduced-motion]`；卸载清理监听与根属性 |
| `SiteShell` | 公共壳布局 | skip link（聚焦可见）、唯一 `main`、完整 landmark |

`MotionProvider` 通过 `useMotion()` 暴露 `reduced` / `preference` / `isAllowed(feature)` / `transition(kind)`；组件不得自己写魔法时长。降级时瞬时状态切换、`aria-live` 播报与空/错/加载态完整保留（[07 §4](../../../docs/w0-baseline/07-motion-spec.md)）。

## 3. Storybook

- 配置：`.storybook/main.ts`（`@storybook/vue3-vite` 8.6.19 + addon-essentials + addon-a11y）、`.storybook/preview.ts`（`.oj-v2` decorator、导入全部令牌与组件样式）
- 示例：7 个 stories 文件覆盖 **23 个 story**，每个组件至少一个独立 story；`Design System/Catalog` 一次性渲染多数组件，作为长内容视觉基线
- 构建：`npm run build:storybook` → `storybook-static/`（不入库，由 CI 重建）

## 4. 组件测试 / axe / 视觉基线

| 资产 | 命令 | 判定 |
|---|---|---|
| 组件行为单测（Vitest + happy-dom + Vue Test Utils） | `npm test` | 69 个测试全绿；覆盖清单完整性、令牌静态检查、键盘、焦点陷阱、判题语义、动效降级 |
| 组件级 axe（真实 Chromium） | `npm run a11y:components` | 每个 story 单独扫描 WCAG 2.0/2.1/2.2 A+AA；**serious + critical = 0** |
| 视觉回归基线 | `npm run visual:baseline` / `npm run visual:check` | 浅/深 × 桌面 1366×768 / 移动 320×568 × 完整/减少动效；320px 无横向溢出；`--check` 逐字节 sha256 比对 |

视觉基线存 `docs/w0-baseline/visual-baseline/`（PNG + `manifest.json`）。`Date.now` 在截图时冻结，倒计时文本可复现。`full` / `reduced` 的静态截图可能同 sha（动画在截图时已播放完毕），降级是否生效以运行时「动效探针」（`transform` / `transition-duration`）与组件测试 `isMotionAllowed` 为准。

## 5. 与验收项的映射

| 验收项 | 本批证据 |
|---|---|
| §5 B2「组件只消费令牌，不硬编码判题色」 | 组件测试静态检查 `components.css` 无十六进制色、无全局强制覆盖、`var(--oj-*)` > 80 处 |
| §5 B2「axe 严重/致命为零；全键盘；200% 缩放与 320px 布局不破」 | `2026-11-21-w1-component-axe.txt`（23 story 全 0）；视觉基线 320×568 横向溢出 0；组件测试 Tabs/Dialog 键盘与焦点用例 |
| §5 B2「减少动态效果开启时入场/视差/自动轮播禁用且功能完整」 | `motion.ts` 纯函数 + MotionProvider 组件测试 + 视觉基线动效探针 |
| §5 B2「后台代表性页面视觉回归（D7）」 | 本批**未改动** `header.php`/`footer.php`/`css.php`/`js.php`，D7 触发条件不成立；由 `verify-w1.py` T5 回归确认后台与旧路径未受影响 |
| §5 B2「会话保活 iframe 与 `#csrf` 注入仍存在（D6）」 | 同上，由 `verify-w1.py` T5 回归确认 |
| 04 回归用例 QUA-02/03/04/05 | 组件 axe / 动效 / 视觉矩阵证据归档在 `docs/w0-baseline/baseline-data/` |

## 6. 复测命令

```bash
cd src/web/frontend
npm run typecheck && npm run lint && npm run stylelint && npm run format:check && npm test
npm run build && npm run check:bundle
npm run build:storybook
npm run a11y:components      # 组件级 axe 报告
npm run visual:check         # 同浏览器逐字节复现视觉基线
```
