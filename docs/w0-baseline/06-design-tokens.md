# 06 · 设计令牌表（视觉规范冻结）

> 对应主方案 §7、分批计划 B2 关键任务 1。本批冻结「语义令牌与取值」，B2 落地为 CSS 自定义属性 + TS 类型 + Storybook。
> 设计方向：**算法脉冲 / Code Pulse**（理性、精确、竞技、年轻）。

---

## 1. 硬规则

1. **令牌是组件唯一视觉事实来源**；业务组件不直接写十六进制判题色，不写死间距/圆角/阴影。
2. 浅色、深色、高对比焦点使用**同一套语义名**，只换映射值；暗色**不是**简单反色。
3. **不沿用 `theme/css/dark.css`** 的 `filter: invert(1) hue-rotate(180deg)` 整页反色写法（该文件还含原生 CSS 不合法的 `//` 注释与嵌套 `img{}`），暗色由语义令牌重新实现。
4. 新组件置于 `.oj-v2` 作用域或 CSS Modules；**禁止用全局 `!important` 覆盖 Semantic UI**。
5. AC/WA/CE/TLE/MLE/RE/Pending 等判题语义**同时有文字与图标**，颜色只作辅助；提供图例。
6. 正文对比度 ≥ 4.5:1，大文本 ≥ 3:1；焦点指示清晰且不被 sticky 区域遮挡。
7. 字体：中文优先系统无衬线，品牌标题可延续 Exo；代码用等宽并 `font-display: swap`；**不新增多套中文 Web 字体**。

---

## 2. 色彩令牌

### 2.1 表面与文本（`color.surface.*` / `color.text.*`）

| 语义令牌 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `surface.canvas` | `#F8FAFC` | `#0B1120` | 页面画布（低对比网格 / 局部径向渐变 / 静态噪点） |
| `surface.base` | `#FFFFFF` | `#111827` | 卡片、表格、弹层主体 |
| `surface.raised` | `#FFFFFF` | `#1E293B` | 浮层、下拉、Toast |
| `surface.sunken` | `#F1F5F9` | `#0F172A` | 代码块、样例块、输入框底 |
| `surface.border` | `#E2E8F0` | `#334155` | 1px 半透明边界 |
| `surface.overlay` | `rgba(15,23,42,.45)` | `rgba(0,0,0,.6)` | 遮罩（Dialog/Drawer 背景） |
| `text.primary` | `#0F172A` | `#F8FAFC` | 正文、标题 |
| `text.secondary` | `#475569` | `#CBD5E1` | 次要说明、表头 |
| `text.muted` | `#64748B` | `#94A3B8` | 时间戳、占位、禁用 |
| `text.inverse` | `#FFFFFF` | `#0B1120` | 主按钮文字 |
| `text.link` | `#4338CA` | `#818CF8` | 链接 |

### 2.2 品牌（`color.brand.*`）

| 语义令牌 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `brand.primary` | `#4F46E5` | `#6366F1` | 电光靛蓝：主操作、激活态、进度 |
| `brand.primary_hover` | `#4338CA` | `#818CF8` | hover |
| `brand.accent` | `#0891B2` | `#22D3EE` | 青色辅助高光、数据高亮 |
| `brand.focus` | `#6366F1` | `#A5B4FC` | 焦点环（2px + 2px offset） |
| `brand.glow` | `rgba(79,70,229,.12)` | `rgba(99,102,241,.18)` | 重要结果光边，不做夸张发光文字 |

> 判题颜色**独立为语义色，不与品牌色混用**；玻璃效果只用于导航/浮层/重点卡片，不大面积叠加 blur。

### 2.3 判题语义（`color.verdict.*`）

| 语义令牌 | 浅色 | 深色 | 结果 | 必需的非颜色表达 |
|---|---|---|---|---|
| `verdict.accepted` | `#15803D` | `#4ADE80` | AC (4) | 文字「正确 / Accepted」+ ✓ 图标 |
| `verdict.wrong` | `#B91C1C` | `#F87171` | WA (6) / PE (5) | 文字「答案错误 / 格式错误」+ ✗ 图标 |
| `verdict.resource` | `#B45309` | `#FBBF24` | TLE(7) / MLE(8) / OLE(9) / RE(10) / CE(11) | 各自文字 + ⚠/⏱ 图标 |
| `verdict.pending` | `#475569` | `#94A3B8` | PD(0) / PR(1) / 14 / 15 / RP(16) | 文字「等待中」+ ◌ 图标 |
| `verdict.running` | `#0E7490` | `#22D3EE` | CI(2) / RJ(3) / RJ(17) | 文字「编译中 / 判题中」+ ⟳ 图标 |
| `verdict.neutral` | `#334155` | `#CBD5E1` | CO(12) / TR(13) | 文字「编译成功 / 测试运行」 |

`/api/v1` 的 `verdict_tone` 返回**语义令牌名**（`neutral/info/success/warning/danger`），不返回十六进制值。

---

## 3. 间距、圆角、阴影、字体、布局

| 类别 | 令牌 | 取值 |
|---|---|---|
| 间距 | `space.1..12` | `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96` px（4px 基准） |
| 圆角 | `radius.sm/md/lg/xl/full` | `4 / 8 / 12 / 16 / 9999` px |
| 阴影 | `elevation.1..4` | 由 `0 1px 2px` 递增到 `0 12px 32px`，深色模式降低不透明度并加 1px 边界 |
| 字体 | `font.body` | `system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif` |
| 字体 | `font.display` | `Exo, font.body`（沿用现有 `Exo.css`，`font-display: swap`） |
| 字体 | `font.mono` | `FiraMono, ui-monospace, SFMono-Regular, Consolas, monospace` |
| 字号 | `font.size.xs..2xl` | `12 / 13 / 14 / 16 / 18 / 24 / 32` px；紧凑表格不小于 12px |
| 行高 | `font.line.tight/normal/loose` | `1.3 / 1.6 / 1.8` |
| 布局 | `layout.content` | `1280px`（常规内容最大宽度） |
| 布局 | `layout.wide` | `1600px`（提交工作区、榜单） |
| 布局 | `layout.readable` | `720px`（读题列舒适行宽） |
| 布局 | `layout.gutter` | `16px`（桌面）/ `12px`（移动） |
| 层级 | `zIndex.*` | `base 0 / sticky 100 / dropdown 300 / overlay 500 / dialog 700 / toast 900 / tooltip 1000` |

**密度两档**：`density.comfortable`（默认，`space.4` 行距）与 `density.compact`（表格行距 `space.2`）；移动端把次要字段折叠到详情，不靠无限缩小字体塞入桌面表格。

---

## 4. 主题切换

- 浅/深/跟随系统三态；**初始主题在首屏 CSS 之前确定**，避免闪烁；尊重 `prefers-color-scheme` 并允许用户覆盖。
- `prefers-contrast: more` 时提升 `surface.border` 与 `text.*` 对比、加粗焦点环，不改变语义名。
- 主题只切换令牌映射值，组件代码不写主题分支。
- 后台 Bootstrap 2/3 外壳不套用 `.oj-v2`；公共壳改动必须跑后台视觉回归（D7）。

---

## 5. 评审检查单（B2 验收对照）

- [ ] 组件只消费令牌，业务组件不直接写十六进制语义色。
- [ ] 浅/深/高对比焦点用同一语义映射；暗色无 filter 反色。
- [ ] 判题结果全部有文字/图标等价表达，颜色只作辅助。
- [ ] `.oj-v2` 作用域隔离生效，无全局 `!important` 覆盖 Semantic UI。
- [ ] axe 严重/致命问题为零；全键盘可操作；200% 缩放与 320px 布局不破。
- [ ] 后台代表性页面视觉回归通过（D7）。
- [ ] 会话保活 iframe 与 `theme/js.php` 的 `#csrf` 注入仍存在（D6）。
