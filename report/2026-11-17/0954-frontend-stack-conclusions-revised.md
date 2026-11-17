# 修订后的前端技术栈结论（v2）

日期：2026-11-17 09:54
性质：结论修订，**未改动任何源代码**；仅新增本文档，并在 09:36 版建议文档顶部加勘误注记
依据：`report/2026-11-17/0952-frontend-stack-recommendations-corrections.md`（09:52 纠错报告）+ 本次逐条复核
效力：**本文取代 `frontend-stack-recommendations.md`（09:36）中的相关事实与执行清单**；该文战略方向保留，P1 死资产清单作废。

---

## 一、我上一轮错在哪（逐条认领）

| # | 09:36 原结论 | 复核事实 | 修正 | 性质 |
|---|---|---|---|---|
| 1 | `theme/css/Chart.min.js` 全站加载但无 `new Chart(...)` 绑定，属死加载，建议从 `footer.php` 移除 | `theme/problemstatus.php:103` 有 `var pie = new Chart(... 'pie_chart' ...)`；该页 `:181` include `theme/footer.php`，而 Chart.min.js 正由 `footer.php:4` 全站加载 | **在用资源**，不得删除；减负应改为"从全站加载 → 仅 problemstatus.php 按页加载" | 硬错误（照做会弄坏单题统计饼图） |
| 2 | `vendor/vue/vue2.min.js` 未接入任何页面，属"半吊子现代化" | `admin/langmask.html:7` `<script src="../vendor/vue/vue2.min.js">`，后台语言掩码工具页实际加载 | **后台在用资源**，从死资产清单移除 | 硬错误 |
| 3 | `theme/bootstrap-theme.min.css` 列入 P1#4 删除清单（括注"若无引用"） | `admin/menu2.php:13` 实际 `<link ... theme/bootstrap-theme.min.css>` | **有引用**，删除会破坏后台菜单样式；明确排除 | 误导（虽留余地但列入清单本身不妥） |
| 4 | "KaTeX 0.13 → 0.16.x" | `theme/js/katex.min.js` = **0.13.13**、`theme/css/katex.min.css` = **0.12.0**，CSS/JS 版本不匹配；且整套 KaTeX JS 无任何 PHP 引用，仅 `css.php:21` 全站加载其 CSS | 版本表述更正为"JS 0.13.13 / CSS 0.12.0（不匹配）"；动作从"升级"改为**整套清除** | 小误 |
| 5 | "lang/*.php 里还有 8 处注释残留" | `grep -c` 实测：cn/cnt/en/fa/ko/th/ug 各 2 处，ru.php 0，共 **14 处** | 计数更正为 14 | 小误 |
| 6 | "文档没跟上重构，文档同步是当下第一件事"、P0#2、"上次重构未留下工作报告，建议补记" | 09:43–09:44 已完成：`AGENTS.md`(34/65 行)、`docs/web-php-files.md`(37)、`docs/technology-architecture.md`(23) 已改为 `theme/` 单主题；`docs/web-directory-reorganization.md` 已加注；目录变更工作报告 `0944-theme-consolidation.md` 已补 | **该节撤回**（当时成立，现已过期）；P0 中删除"文档同步"事项 | 时效性过期 |

**仍然有效、尚未处理的两点**（原报告说得对）：`frontend-motion-optimization-plan.md` 仍有 **21 处** `template/syzoj` 路径待替换；`lang/*.php` 的 14 处旧路径注释仍在。

### 错因（方法论，后续必须遵守）

1. **只 grep `*.php`，漏掉 `.html`** —— `admin/langmask.html` 因此被判为"未接入"。
2. **沿用既有报告的间接结论而未自行验证构造调用** —— `frontend-stack-inventory.md` 说 "Chart.js 未见实际绑定使用"，我照抄了，没 grep `new Chart` / `echarts.init` / `Vue(`。
3. **计数靠目测**，没用 `grep -c`。
4. **结论有时效性**：09:36 的判断在 09:44 之后失效，文档里应标注基线时间。

> 规则：判定"死资产"必须 ① 全文件类型（`*.php` + `*.html` + `*.js` + `*.css`）检索文件名；② 检索实际构造/初始化调用；③ 逐条列出引用点；④ 计数用命令；⑤ 标注核查基线时间。

---

## 二、修订后的核心结论

### 战略判断（不变，纠错报告亦认可）

**不重写、不上 Vue/React 全家桶、不引入 Vite/Webpack 构建链**。这是"老架构、活项目"——PHP 单体 + 本机 ptrace 判题核心是资产，无构建链让部署只依赖一条 `deploy.sh`。排序仍是 **安全 > 一致性 > 减负 > 结构 > 增强**。

### 保留、经复核无误的事实

- 全站实际加载 **Bootstrap 3.x**（`theme/bootstrap.min.css` v3.3.0，经 `theme/css/style.css:1` `@import`；`theme/bootstrap.min.js` v3.4.1，经 `theme/js.php:24`）+ **Semantic UI 2.4.2**（`theme/css/semantic.min.css`，`css.php:20`）——**双 UI 框架并存仍是最大结构性负担**；`theme/js/bootstrap.min.js` 的 v4.5.0 确为无引用死文件。纠正旧盘点"Bootstrap 4.5.0"正确。
- `marked 0.7.0` 被 problem / contest / viewnews / ceinfo / reinfo 共 5 页用于渲染用户可控内容；`markdown-it 14.1.0` 已在库且 `theme/problem.php:325` 已有分支——**"迁移做了一半"属实**，仍是唯一带安全属性的事项。
- 顶层 `theme/semantic.min.css`、`theme/tex-chtml.js`、`theme/katex.min.css` 为死副本；实际加载 `theme/js/tex-chtml.js`（problem / viewnews / reinfo 三页）。
- **KaTeX 整套 JS 无 PHP 引用**、`css/katex.min.css` 却全站加载；公式实际渲染者是 MathJax 3。"二选一、清 KaTeX 残留"成立（但动作改为整套清除，见下）。
- `morris.min.css` 全站加载（`css.php:22`）无对应 JS；`jsmind*`、`luogu.js`、`markdown.js`、`marked.esm.js`、`utility.js`（Node/cheerio 脚本）、`js/MathJax.js`（仅出现在 `js.php` 的 HTML 注释里）无引用；`html5shiv/respond` 仅 lostpassword / lostpassword2 / contestrank-team 三页。
- `theme/js.php` 的 marquee 跑马灯 + QQ 群二维码 `console.log`；`submitpage.php:21` 过期 `2025-3-31` 营销代码；`header.php:125` 的 `?spa` 跳外壳而 `footer.php` 无条件输出 `</body></html>`；后台走独立 `admin-header.php` / `menu2.php`。
- `pages/`、`api/`、`admin/`、`index.php`、`deploy.sh` 已同步 `theme/` 路径。

### 变化的部分（本次调整）

| 维度 | 09:36 版 | **09:54 修订版** |
|---|---|---|
| Chart.min.js | 全站死加载 → 删除 | **在用（problemstatus 饼图）→ 从 `footer.php` 移到 `problemstatus.php` 按页加载** |
| vue2.min.js / bootstrap-theme.min.css | 列入/隐含为可清理 | **明确为后台在用依赖，排除出删除清单** |
| 后台依赖 | 未单列 | **新增"后台专属依赖"清单：`bootstrap-theme.min.css`(menu2)、`vendor/vue/vue2.min.js`(langmask)、`theme/jquery.min.js`(admin-header)**，与前台死资产清理分离 |
| KaTeX | 建议升级 0.13 → 0.16.x | **整套清除**（JS 0.13.13 / CSS 0.12.0 不匹配且 JS 无引用） |
| 文档同步 | 列为 P0 第一件事 | **已完成，从待办移除**；剩余仅为"动效方案 21 处路径替换 + lang 14 处注释" |
| P1 死资产清单 | 含 3 个在用资源 | **重写为修正版清单（见下）** |

---

## 三、修订后的执行清单

### P0（不变，可立即推进）

1. **marked 0.7.0 → markdown-it 14.1.0 统一**（含 HTML 白名单/转义策略），逐页 `php -l` + 题面/公告/CE/RE 四类渲染回归。
2. 把 `frontend-motion-optimization-plan.md` 的 **21 处** `template/syzoj` 路径整体替换为 `theme/`。
3. （低优先，可并入）清理 `lang/*.php` 的 **14 处**旧路径注释。

### P1（修正版，执行前必读）

- 冻结双 UI 框架：以 Semantic UI 为唯一前台框架，停止新增 Bootstrap 组件，逐步替换 `.progress` / `.pagination` / `.btn`；后台不动。
- **按页加载重资源**（这是"跳转丝滑"最实在的一步）：`tex-chtml.js`(797 KB) → 题面/公告/运行信息页；`echarts.min.js`(987 KB) → 统计/用户页；`markdown-it.min.js`(123 KB) → Markdown 页；**`Chart.min.js`(159 KB) → 仅 `problemstatus.php`**；公共库加 `defer`。
- **可安全删除（已确认无引用）**：`theme/js/bootstrap.min.js`(v4.5.0)、顶层 `theme/semantic.min.css`、顶层 `theme/tex-chtml.js`、顶层 `theme/katex.min.css`、`theme/js/{jsmind,jsmind.draggable,luogu,markdown,marked.esm,utility}.js`、`theme/js/MathJax.js`（注释残留）、整套 KaTeX（`js/katex.min.js`、`js/auto-render.min.js`、`css/auto-render.min.js`、`css/katex.js`、`css/katex.min.css`）、`css/morris.min.css`。
- **不得删除 / 需改按页加载**：`theme/css/Chart.min.js`（改按页）、`theme/bootstrap-theme.min.css`（menu2 在用）、`vendor/vue/vue2.min.js`（langmask 在用）。
- 清理 `js.php` 与 `submitpage.php` 的噪音。
- **回归重点（新增）**：单题统计页饼图、后台 `menu2.php` 下拉样式、`admin/langmask.html` 工具页 —— 这三项是上一轮误判会直接弄坏的地方。

### P2（不变）

内联 `<style>/<script>` 外置；`js.php` 改造为可重复调用的 `initPage(root)`（CSRF 重注入 + ACE/MathJax/ECharts/Semantic 重初始化，是 PJAX 的硬前置）；`?spa` 契约规范化；新增 `docs/frontend-deps.md` 记录第三方库版本/引用点/是否可升级。

---

## 四、与动效方案的关系（不变）

- `frontend-motion-optimization-plan.md` 的 **P0（View Transitions、进度条/骨架屏、动效 token、CSS hover、`prefers-reduced-motion`）零依赖**，可与本次收敛并行先做。
- **P1/P2 之前必须先完成 P0/P1 收敛**：双 UI 框架不清理，基于错版本调的过渡样式会被另一份 CSS 覆盖；`js.php` 一次性 CSRF 注入不改造，任何片段切换都会让 POST 全被 `check_post_key.php` 拒绝。
- 动画库选型维持原结论：优先原生 CSS / 浏览器 API，复杂时间轴才用 GSAP，列表增删用 AutoAnimate，Three.js / Rive 不进核心功能页。

---

## 五、工作报告（按 AGENTS.md 要求）

- **任务目标**：依据 09:52 纠错报告，核实并调整 09:36 的前端技术栈结论。
- **所做改动**：**未修改任何源代码、配置或数据**。新增本文档；在 `frontend-stack-recommendations.md` 顶部追加勘误注记（未覆盖原文）；更新项目记忆。
- **核查方式**：Read / Grep / `head -c` / `grep -c` / `ls -lt` 只读操作。逐条复核：`theme/problemstatus.php:103` 的 `new Chart(...)` 与 `:177` 的 `pie.generateLegend()`；`admin/langmask.html:7` 的 vue2 引用；`admin/menu2.php:13` 的 bootstrap-theme 引用；KaTeX JS `0.13.13` / CSS `0.12.0` 版本串与唯一引用点 `css.php:21`；`lang/*.php` 注释计数（7×2=14，ru.php 0）；`AGENTS.md` / `docs/web-php-files.md` / `docs/technology-architecture.md` 的 theme 表述；`frontend-motion-optimization-plan.md` 中 21 处旧路径。
- **验证结果**：纠错报告 2 处硬错误、1 处误导、2 处小误、1 节过期**全部属实**，予以采纳；战略方向与其余事实结论经复核无误，予以保留。
- **遗留问题 / 后续建议**：是否按修正后清单执行 P1 清理、是否替换动效方案路径与 lang 注释，待用户确认；删除前按 AGENTS.md 在部署实例复核无动态拼接加载路径；`0944-theme-consolidation.md` 提到的 MathJax 字体目录缺字（合并前后一致）属独立遗留问题，与本次结论无关。
