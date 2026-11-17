# 对现有前端技术栈的建议

> **⚠️ 本文已被修订（2026-11-17 09:54）**：经 `report/2026-11-17/0952-frontend-stack-recommendations-corrections.md` 核实，本文存在 2 处硬错误（Chart.min.js、vendor/vue/vue2.min.js 被误判为死资源）、1 处误导（bootstrap-theme.min.css）、2 处小误（KaTeX 版本、lang 注释计数），且"文档同步"一节已过期。**请以 `report/2026-11-17/0954-frontend-stack-conclusions-revised.md` 为执行依据**；本文的战略方向仍成立，但 P1 死资产清单不可直接照做。

日期：2026-11-17 09:36
性质：只读诊断 + 技术判断，**未改动任何源代码**
基线说明：项目在今日 09:31–09:32 完成了一次主题目录重构（`src/web/template/syzoj` + `template/bs3` → 单一 `src/web/theme/`），本建议基于**重构后**的实际代码重新核查，并纠正了此前盘点报告中的若干结论。

---

## 〇、先给结论

**不要重写，不要上 Vue/React 全家桶，不要引入 Vite/Webpack 构建链。建议做的是"收敛"**：把现在"堆叠"起来的技术栈收缩成一套，把重复资源变成单一来源，优先修掉安全项，然后才谈动效与体验增强。

理由：这是"老架构、活项目"——PHP 单体 + 本机 ptrace 判题核心是项目最有价值的资产，高校 OJ 的功能需求稳定，无构建链虽然"土"，却让任何 UMD 浏览器即用库可以直接引入、部署脚本不依赖 Node 生态。为了前端现代化去重写 Web 层，收益远低于风险（参见 `tech-stack-assessment.md`）。

一句话排序：**安全 > 一致性 > 减负 > 结构 > 增强**。

---

## 一、当前实际状态（含对既有报告的纠正）

### 1.1 重构做得比较彻底，但文档没跟上

- `template/` 目录已完全移除，改为单一 `theme/`；`$OJ_TEMPLATE` / `$OJ_ASSET_TEMPLATE` 已从 `db_info.inc.php.example` 与代码中移除，全站改为硬编码 `theme/...`。
- `pages/`、`api/`、`admin/`、`index.php`（`require 'theme/index.php'`）、`deploy.sh` 的 `check_project_files`（检查 `src/web/theme/index.php`、`theme/jquery.min.js`）**都已同步**，路径检查不会断。
- `theme/css/style.css:1` 的 `@import url('../bootstrap.min.css')` 指向 `theme/bootstrap.min.css`，文件存在，未断链。
- **但** `AGENTS.md`（第 34、65 行）、`docs/web-php-files.md`（37–38 行）、`docs/technology-architecture.md`（23 行）仍写着 `template/syzoj/` 与 `template/bs3/`；`lang/*.php` 里还有 8 处 `// template/../reinfo.php` 之类注释残留。按 AGENTS.md"行为或结构变化时同步更新 docs 与 README"的约定，**文档同步是当下第一件该做的事**。
- 连带影响：今日 09:18 产出的 `report/2026-11-17/frontend-motion-optimization-plan.md` 全部路径仍为 `template/syzoj/...`，实施前需整体替换为 `theme/...`（方案本身仍有效）。

### 1.2 重要纠正：全站跑的是 Bootstrap 3.x，不是 4.5.0

此前 `frontend-stack-inventory.md` 记为 "Bootstrap 4.5.0"，实测文件头显示：

| 文件 | 版本 | 是否实际加载 |
|---|---|---|
| `theme/bootstrap.min.css` | **Bootstrap v3.3.0** | 是（`theme/css/style.css:1` 全站 `@import`） |
| `theme/bootstrap.min.js` | **Bootstrap v3.4.1** | 是（`theme/js.php:24` 全站加载） |
| `theme/js/bootstrap.min.js` | **Bootstrap v4.5.0** | **否**，无任何 PHP 引用（死文件） |
| `theme/css/semantic.min.css` | Semantic UI 2.4.2 | 是（`theme/css.php:20` 全站加载） |
| `theme/semantic.min.css`（顶层） | Semantic UI 2.4.2（628464 B，与 css/ 那份 628345 B 不同） | **否**（死副本） |

也就是说：**前台同时叠加了两套 UI 框架的 CSS/JS（Bootstrap 3 + Semantic UI 2.4.2），且仓库里还躺着第三份 Bootstrap 4.5.0 的 JS**。这解释了为什么模板里到处是内联 `style="..."` 覆盖——两个框架的 `.menu` / `.item` / `.button` / `.container` / `.progress` 选择器互相打架。这是当前前端栈**最大的结构性负担**。

### 1.3 其他重复与死资产（实测引用关系）

| 资源 | 状态 |
|---|---|
| `theme/tex-chtml.js`（797 KB，顶层） | 死副本；实际加载的是 `theme/js/tex-chtml.js`（problem / viewnews / reinfo 三页） |
| `theme/katex.min.css`（顶层） | 死副本；`css.php` 加载的是 `theme/css/katex.min.css` |
| `theme/js/katex.min.js` + `auto-render.min.js` + `css/auto-render.min.js` | **整套 KaTeX JS 无 PHP 引用**，但 `katex.min.css` 却全站加载 —— 公式实际只用 MathJax 3（`tex-chtml.js`），KaTeX 属半套残留 |
| `theme/css/Chart.min.js`（159 KB） | **`footer.php:4` 全站加载，但全项目无 `new Chart(...)` 绑定**（死加载） |
| `theme/css/morris.min.css` | `css.php:22` 全站加载，无对应 JS/使用 |
| `theme/js/jsmind.js`、`jsmind.draggable.js`、`luogu.js`、`markdown.js`、`marked.esm.js`、`MathJax.js`、`utility.js` | 无任何 PHP 引用 |
| `theme/js/utility.js` | 是 **Node 脚本**（用 `cheerio.load` / `require('js-yaml')`），混在浏览器资源目录里，存在被误当浏览器脚本加载的风险 |
| `theme/js/html5shiv.js`、`respond.min.js` | 仅 `lostpassword*.php`、`contestrank-team.php` 三页引用，IE8 兼容 shim，现代浏览器无意义 |
| `vendor/vue/vue2.min.js` | 未接入任何页面，属"半吊子现代化"痕迹 |
| `theme/js.php` | 每页注入 `marquee` 跑马灯、`console.log` 打印 QQ 群二维码 ASCII；`submitpage.php` 里还有 `if (time() < strtotime('2025-3-31'))` 的哪吒壁纸过期营销代码 |

---

## 二、具体建议（按优先级）

### P0 — 立即处理（安全 + 一致性）

**1. 把 Markdown 渲染统一到 markdown-it 14.1.0，淘汰 marked 0.7.0**
- 现状：`marked.min.js`（0.7.0，2019）被 `problem.php`、`contest.php`、`viewnews.php`、`ceinfo.php`、`reinfo.php` 共 5 页用于渲染**题面/公告等用户可控内容**；而 `markdown-it.min.js`（14.1.0）已在 `theme/js/`，且 `theme/problem.php:325` 已有 `$OJ_MARKDOWN == "markdown-it"` 分支——**迁移其实做了一半**。
- 建议：完成另一半。统一走 markdown-it，并明确 HTML 白名单/转义策略（题面由管理员编辑，但公告、用户提交相关内容仍需防 XSS）；逐页 `php -l` + 浏览器走通题面、公告、编译错误、运行信息 4 类渲染。
- 理由：这是**唯一带安全属性**的一条，优先级高于所有视觉优化。

**2. 同步文档与交付物路径**
- 更新 `AGENTS.md`、`docs/web-php-files.md`、`docs/technology-architecture.md`、`README.md` 中的 `template/syzoj/` / `template/bs3/` → `theme/`，并说明"单主题、无 `$OJ_TEMPLATE` 切换"。
- 更新今日 `frontend-motion-optimization-plan.md` 的路径（否则照着方案实施会找不到文件）。
- 清理 `lang/*.php` 的旧路径注释。

### P1 — 收敛与减负（收益最明显）

**3. 冻结"双 UI 框架"，以 Semantic UI 为唯一前台框架**
- 现实判断：前台视图几乎全用 `.ui.*`（`header.php` 的 `.ui.fixed.menu`、`.ui.container`，各页 `.ui.table` / `.ui.button` / `.ui.segment`），Bootstrap 主要只贡献了 `style.css` 的 `@import`、`.progress`（题库通过率）、`.pagination`（首页新闻）、`.btn`（提交页零散按钮）以及 `js.php` 的 `bootstrap.min.js`。
- 建议分两步：① 短期——**停止新增 Bootstrap 组件**，把 `bootstrap.min.js` 从全站 `js.php` 中移除（当前似乎只用到 dropdown/modal，而 Semantic 自带），把 `bootstrap.min.css` 的 `@import` 换成只保留 normalize + grid 的精简片段；② 长期——把 `.progress` / `.pagination` / `.btn` 逐一换成 Semantic UI 等价类，最终只留一套 CSS。
- 收益：减少约 114 KB CSS + 40 KB JS 的全站负担，消除选择器冲突，之后做动效（统一 `transition`/`transform`）才不会踩到两套框架的默认样式。
- 注意：`admin/` 后台走独立的 `admin-header.php` / `menu2.php`，用的是 `../theme/jquery.min.js` 与 Bootstrap 风格，**后台可以暂不动**，不要为了统一把管理页改坏。

**4. 消除重复资源，建立"单一来源"**
- 删除死副本：`theme/js/bootstrap.min.js`（v4.5.0，与在用的 v3.4.1 冲突）、`theme/semantic.min.css`（顶层）、`theme/tex-chtml.js`（顶层）、`theme/katex.min.css`（顶层）、`theme/bootstrap-theme.min.css`（若无引用）。
- 统一约定：**所有 JS 放 `theme/js/`、所有 CSS 放 `theme/css/`、PHP 视图放 `theme/` 顶层**；`css.php` / `js.php` / `footer.php` 只从固定子目录取资源。现在"顶层和子目录各一份、还不同版本"是最容易出事的状态。
- 删除前按 `docs/web-directory-reorganization.md` 的提醒，在部署实例上确认无动态拼接路径的加载方式；删除是普通文件操作，不涉及个人目录，风险可控。

**5. 资源加载策略：从"全站打包"改为"按页加载"**
- 立即移除：`footer.php` 全站的 `Chart.min.js`（159 KB，无使用）、`css.php` 的 `morris.min.css`、全站 `katex.min.css`（若确认不用 KaTeX）。
- 按页加载：`tex-chtml.js`（797 KB）、`echarts.min.js`（987 KB）、`markdown-it.min.js`（123 KB）、`katex.js` 只在题面/统计/用户页引入；公共库加 `defer`，关键 CSS `preload`，字体 `font-display: swap`。
- 公式引擎**二选一**：现在 KaTeX 的 CSS 全站加载、JS 没人用，MathJax 3 才是实际渲染者 → 建议保留 MathJax，清掉 KaTeX 残留；或反过来（KaTeX 更快，但要改 5 个页面的渲染调用并回归公式显示）。
- 收益：直接改善上一轮方案里诊断出的"每次导航重复下载执行 MB 级资源"，是"页面跳转丝滑"最实在的一步，且不依赖任何动画库。

**6. 清理模板噪音**
- `js.php`：`marquee` 跑马灯改为静态公告条（或直接用 Semantic 的 message 组件）、移除 `console.log` 二维码 ASCII；`tr` 的 hover 由 JS `addClass("active")` 改为 CSS `:hover`（顺带为将来的局部刷新省一次重绑定）。
- `submitpage.php`：移除已过期的 `2025-3-31` 背景判断与外链 GIF。
- 这两个文件是全站每页都执行的，清理收益覆盖 100% 页面。

### P2 — 结构与长期（可选，不必急）

**7. 把内联 `<style>` / `<script>` 外置**
- `problem.php`、`submitpage.php`、`index.php`、`status.php`、`footer.php` 等含大量内联样式与脚本。集中到 `theme/css/` 与 `theme/js/` 后可被浏览器缓存、便于加 CSP、便于做统一动效 token。
- 不必一次做完，按"改动到哪一页就顺手外置哪一页"的节奏推进。

**8. 把 `js.php` 改造成可重复调用的初始化入口**
- 现在它假设"一页只执行一次"：`$("form").append('<div id="csrf"/>')` + `$("#csrf").load("csrf.php")` 注入 CSRF。上一轮方案里的 PJAX / 片段切换一旦实施，局部替换后 CSRF token 会失效、所有 POST 表单被 `check_post_key.php` 拒绝。
- 建议改为 `window.OJ.initPage(root)` 形式：可重复调用、只处理传入容器内元素、内部包含 CSRF 注入与组件初始化（ACE / MathJax / ECharts / Semantic 下拉）。这是"页面切换丝滑化"的**前置工程项**，不是可选项。
- 同时规范化 `?spa`：`header.php:125` 跳过外壳但 `footer.php` 无条件输出 `</body></html>`，片段 DOM 不完整；且 `?spa` 被 problem（显示样例/提示）、submitpage（隐藏上传控件 + AJAX 提交）、contestrank-oi（去外壳下载）复用了不同语义。建议新增独立片段契约，不要继续往 `?spa` 里塞含义。

**9. 明确"不做什么"（同样重要）**
- 不引入 Vue/React 做重写：`api/` 只是表单处理端点，不是 REST API；OJ 页面绝大多数是只读展示 + 少数表单，jQuery/Semantic 完全够用。真需要局部响应式交互，用 Alpine.js / petite-vue 这类无构建渐进库即可，且先论证必要性。
- 不上 Vite/Webpack：部署脚本只装 Nginx/PHP/MariaDB，引入 Node 构建链会破坏"一条 deploy.sh 装完"的运维 simplicity。
- 不改 `ace/`、`bootstrap/`、`kindeditor/`、`highlight/`、`mergely/` 等第三方目录（AGENTS.md 硬约束）；升级第三方库应"新增独立目录 + 改引用"，不要原地覆盖。
- 不碰 `src/core/` 判题核心与 `db.sql`。

**10. 建立第三方库版本清单**
- 现在版本只能靠读文件头猜（本次就发现了 3 份不同 Bootstrap）。建议在 `docs/` 增加一份 `frontend-deps.md`，记录库名 / 版本 / 文件 / 引入位置 / 是否可升级。KaTeX 0.13 → 0.16.x、marked → markdown-it 的迁移结论也写进去，避免下次再盘一遍。

---

## 三、与上一轮动效方案的关系

- 今日 `frontend-motion-optimization-plan.md` 的 **P0 阶段（View Transitions、进度条/骨架屏、动效 token、CSS hover、`prefers-reduced-motion`）零依赖、不引入任何库**，与本建议的"收敛减负"不冲突，可以并行先做。
- 但 **P1/P2 之前应先完成本建议的 P0/P1**：若双 UI 框架与重复资源不清理，基于错版本调出来的过渡样式很容易在另一份 CSS 里被覆盖；`js.php` 改造成可重复初始化则是 PJAX 的硬前置。
- 动画库选型维持原结论：优先原生 CSS / 浏览器 API；需要复杂时间轴才引入 GSAP；列表增删用 AutoAnimate；Three.js / Rive 不进核心功能页（学生机性能参差）。

---

## 四、优先级与验收

| 优先级 | 动作 | 风险 | 验收 |
|---|---|---|---|
| P0 | marked → markdown-it 统一；文档/路径同步 | 中（涉及 5 页渲染与 XSS 策略） | 每个改动文件 `php -l`；题面/公告/CE/RE 四类页面浏览器走通，公式与代码块正常 |
| P1 | 冻结 Bootstrap、去重资源、按页加载、清理噪音 | 中低（需逐页确认引用） | 全站无 404；首屏资源体积下降；题库/题面/提交/状态/榜单/后台逐页回归 |
| P2 | 内联外置、`initPage()` 初始化入口、`?spa` 契约、依赖清单 | 中高（触及公共外壳） | CSRF 表单全部可用；前进/后退与局部刷新正常；ACE/MathJax/ECharts 重初始化正常 |

项目无自动化测试套件，所有 PHP 改动按 AGENTS.md 执行 `php -l` 并在部署实例上手工走通；清理前在实例复核动态加载路径。

---

## 五、工作报告（按 AGENTS.md 要求）

- **任务目标**：回答"对现有前端技术栈有什么建议"，给出有判断、可执行的收敛方案。
- **所做改动**：**未修改任何源代码、配置或数据**；仅新增本建议文档。
- **核查范围**：`src/web/` 全目录结构（重构后）、`theme/{header,footer,css,js,index,problem,submitpage,status,problemset,viewnews,reinfo,userinfo,conteststatistics,contestrank-team,lostpassword*}.php`、`theme/css/style.css`、`theme/js/` 与 `theme/css/` 清单、`include/db_info.inc.php.example`、`index.php`、`deploy.sh`、`install.sh`、`AGENTS.md`、`docs/*.md`、`report/2026-11-17/` 已有报告；对比了 3 份 Bootstrap/Semantic 文件的版本头。
- **验证方式与结果**：全部为 Read / Grep / Glob / `ls` / `head -c` 只读操作，未运行构建或部署；确认主题重构已同步到 `pages/`、`api/`、`admin/`、`deploy.sh`，但 `AGENTS.md` 与 `docs/` 未同步；确认全站实际为 Bootstrap 3.x + Semantic UI 2.4.2 双框架并存，并纠正了此前盘点中 "Bootstrap 4.5.0" 的记录。
- **遗留问题 / 后续建议**：文档同步与方案路径更新需尽快完成；上次重构未留下工作报告，建议补记一次目录变更说明；待用户确认是否按 P0 → P1 推进，以及是否允许删除已确认的死资源副本。
