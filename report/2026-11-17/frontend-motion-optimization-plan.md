# 大学学院 OJ 前端动效与丝滑跳转优化方案

> 目标场景：大学学院在线评测系统（课程练习、院赛/月赛、ACM/OI 排名、课后刷题）
> 文档性质：只读分析 + 设计方案，**本次不修改任何代码**
> 日期：2026-11-17
> 关联报告：`frontend-stack-inventory.md`（技术栈盘点）、`frontend-animation-feasibility.md`（可行性结论）、`tech-stack-assessment.md`（架构定位）

---

## 一、项目现状总结

### 1.1 这是一个什么系统

**HUSTOJ-lite** 是从 HUSTOJ 精简维护而来的**传统单体在线评测系统（Online Judge）**，面向高校教学与竞赛场景：教师/管理员在后台出题、发公告、办比赛；学生注册登录后浏览题库、阅读题面、提交代码；服务端把代码交给本机判题守护进程编译运行，把结果写回数据库并在状态页展示；比赛期间提供 ACM/OI 排行榜与统计。

系统不是 SPA，也不是前后端分离应用：每个页面都是一次完整的 PHP 服务端渲染请求，浏览器拿到整页 HTML 后再加载一堆 CSS/JS。这一根本特征决定了"页面跳转不流畅"的症结，也决定了优化路线必须是**渐进增强**，而非引入前端框架重写。

### 1.2 技术栈

| 层次 | 技术 | 依据 |
|---|---|---|
| Web 服务 | Nginx + PHP-FPM，PHP 服务端渲染 | `docs/technology-architecture.md`、`install.sh` |
| 前端框架 | jQuery 3.6.1、Semantic UI 2.4.2、Bootstrap 4.5.0（混用） | `header.php` / `css.php` / `footer.php` / `js.php` |
| 代码编辑 | ACE Editor（含 language_tools 等扩展） | `theme/submitpage.php` |
| 题面渲染 | marked 0.7.0 + markdown-it 14.1.0；KaTeX 0.13 / MathJax 3（`tex-chtml.js`） | `problem.php`、`reinfo.php`、`viewnews.php` |
| 代码高亮/对比 | SyntaxHighlighter（`highlight/`）、Mergely + CodeMirror | `showsource.php`、`comparesource.php` |
| 图表 | ECharts 5.1.1（统计/用户页）、Chart.js 2.7.2（全站加载但未见使用）、morris.css | `conteststatistics.php`、`userinfo.php`、`footer.php` |
| 富文本 | KindEditor（后台公告/题面编辑） | `admin/` |
| 工具库 | clipboard.min.js、textFit、jquery.tablesorter、Vue 2（仅存于 `vendor/vue/`，未接入） | `vendor/`、`theme/js/` |
| 数据层 | MariaDB/MySQL，PDO 为主，`include/pdo.php`；`db.sql` 共 15 张表（users、problem、solution、source_code、contest、contest_problem、compileinfo、runtimeinfo、news、privilege、sim、online、custominput 等） | `src/install/db.sql`、`include/` |
| 缓存/会话 | memcached、可选 Redis；PHP Session + Cookie；CSRF（GET/POST 双通道） | `include/memcache.php`、`init.php`、`check_get_key.php`、`check_post_key.php` |
| 判题层 | C/C++ 守护进程：`judged`（调度）+ `judge_client`（编译/运行/ptrace 白名单/rlimit/chroot/比对）+ `sim`（相似度） | `src/core/`、`src/install/judge.conf` |
| 部署 | Ubuntu 22.04/24.04，systemd（`hustoj-judged`）+ cron；本机判题，不用 Docker | `deploy.sh`、`install.sh`、`docs/deployment.md` |

**前端工程特征**：无构建链、无包管理器、无模块打包，纯 `<script>` / `<link>` 标签加载；`$OJ_TEMPLATE = 'syzoj'`，`$OJ_CSS = 'white.css'`（另有 dark/kawai/miku 皮肤）；`$OJ_CDN_URL` 默认为空，资源走本地相对路径。这意味着**任何 UMD/ESM 浏览器即用库可直接引入**，也意味着**改动必须收敛在 `theme/` 内**，不能碰 `ace/`、`bootstrap/`、`kindeditor/`、`highlight/` 等第三方目录（AGENTS.md 约定）。

### 1.3 目录结构

```text
zstuoj/
├── deploy.sh / install.sh / uninstall.sh / uninstall-full.sh   # 部署与卸载（高风险）
├── data/                     # 题目测试数据（部署后实际用 /home/judge/data/）
├── etc/                      # java0.policy 等判题配置示例
├── docs/                     # deployment / technology-architecture / web-php-files 等
├── report/2026-11-17/        # 工作与分析报告（本文件所在处）
├── src/
│   ├── core/                 # 判题核心：judged/ judge_client/ sim/ make.sh
│   ├── install/              # db.sql、judge.conf、bak.sh、java0.policy
│   └── web/                  # PHP 站点根目录（Nginx docroot）
│       ├── *.php             # 兼容入口壳：仅 require pages/ 下同名实现
│       ├── index.php         # 主页（自身含新闻分页/统计逻辑）
│       ├── pages/            # 按功能域组织的用户页面实现
│       │   ├── auth/         # 登录、注册、改密、找回
│       │   ├── problem/      # 题库、题面、单题统计、门户
│       │   ├── contest/      # 比赛、排名、统计、最近比赛
│       │   ├── submission/   # 提交页、状态、编译/运行信息、源码查看
│       │   ├── user/         # 用户资料、在线用户
│       │   └── misc/         # 公告、页面装饰
│       ├── api/              # 表单处理与 AJAX 端点（login/submit/status-ajax/csrf/session…）
│       ├── admin/            # 后台：题目、公告、用户、比赛、权限
│       ├── include/          # 配置、DB、权限、会话、CSRF、缓存、公共函数
│       ├── theme/            # 唯一主题（原 template/syzoj，已合并 bs3 共享资源；header/footer/css.php/js.php + 各页面视图）
│       ├── static/           # 零散自有 CSS/JS（ceinfo.js、reinfo.js、sortTable.js 等）
│       ├── vendor/           # 第三方库（jquery/vue/flot/misc/phpmailer）
│       ├── image/            # logo、背景、轮播图、loader.gif
│       └── ace/ highlight/ kindeditor/ mergely/ bootstrap/   # 第三方资源，禁止手改
```

**渲染链路（关键）**：

```text
根目录 xxx.php（兼容壳）
  → pages/<域>/xxx.php（取数、权限、业务）
  → require "theme/xxx.php"（视图）
      → include header.php  （<head> + css.php + jQuery + 固定导航 #page-header + #main 开启）
      → 页面自身 HTML / 内联 <style> / 内联 <script>
      → include footer.php  （semantic.min.js + Chart.min.js + js.php + 页脚 + </body></html>）
```

`js.php` 每次整页加载都会执行：`$("form").append("<div id='csrf'/>")` 再 `$("#csrf").load("csrf.php")`（异步取 CSRF token）、给表格行绑定 `mouseover/mouseout` 的 `addClass("active")`、注入跑马灯公告、按屏宽调整容器。**任何局部刷新方案都必须处理这套"每页一次性初始化"逻辑**，否则 CSRF 与组件会失效。

### 1.4 核心功能模块

| 模块 | 主要页面 | 说明 |
|---|---|---|
| 账户与权限 | 登录/注册/改密/找回、`userinfo.php`、`online.php` | Session + 权限位（administrator / contest_creator / problem_editor / source_browser…）；CSRF 双通道校验 |
| 题库 | `problemset.php`（搜索/标签/分页）、`problem.php`（Markdown + 公式 + 样例 + 提交入口）、`problemstatus.php` | 题面含文件提交说明、时空限制、通过率 |
| 代码提交 | `submitpage.php`（ACE 编辑、语言选择、测试运行 `#TestRun`、冷却倒计时）、`api/submit.php` | 支持普通提交、`?spa` 下的 `submit.php?ajax` 异步提交、文件上传、编码提交 |
| 判题结果 | `status.php` / `conteststatus.php`、`status-ajax.php`、`ceinfo.php`、`reinfo.php`、`showsource*.php` | `auto_refresh.js` 以 800ms 起、每次 ×2 的退避轮询增量更新结果单元格 |
| 比赛与排名 | `contest.php`、`contestrank.php`（ACM）、`contestrank-oi.php`、`conteststatistics.php`（ECharts）、`recent-contest.php` | 比赛场景切换导航菜单、隐藏练习入口；OI/ACM 双榜 |
| 首页与内容 | `index.php`（轮播、新闻、本月之星、最近比赛）、`viewnews.php` | 轮播为纯 CSS `opacity 1s` 淡入淡出 |
| 后台管理 | `admin/`（题目/数据/公告/用户/比赛/权限/重判） | 独立 `admin-header.php` + `menu2.php`，结构与前台不同 |
| 判题服务 | `judged` + `judge_client` + `sim` | 与前端完全解耦，是项目最有价值资产，**不在本次优化范围内** |

### 1.5 与动画/跳转相关的现状痛点（实测）

1. **整页刷新**：所有 `<a>` 导航、分页（`problemset.php?page=N`、`status.php` Top/Prev/Next）、筛选表单都是整页请求，点击后有白屏与重新布局。
2. **资源重复加载**：每次导航都重新下载并执行 `semantic.min.js`(≈275KB)、`semantic.min.css`(≈628KB)、`bootstrap.min.js`(≈60KB)、`Chart.min.js`(≈159KB)、`tex-chtml.js`(≈797KB)、`katex.js`(≈593KB)、`echarts.min.js`(≈987KB)、`markdown-it.min.js`(≈123KB)、jQuery(≈89KB)；其中 Chart.js 全站加载但据盘点未见实际绑定。
3. **无加载反馈**：仅有 `image/loader.gif`（18px 小图）用于轮询与测试运行；无骨架屏、无顶部进度条、无按钮 loading 态。
4. **动效几乎为零**：全主题自有 CSS 中仅 `style.css` 一个 spinner 旋转、`slide.css` 一个 `opacity 1s`、`white.css` 一条 `transition: all .4s cubic-bezier(...)`、`problem.php` 复制按钮 `opacity .15s`；表格 hover 竟由 JS 动态加 class 实现。
5. **`?spa` 是半成品契约**：`header.php` 中 `if (!isset($_GET['spa']))` 会跳过 `<body>`、导航与 `#main` 开始标签；但 `footer.php` **无条件**输出 `</div></div>…</body></html>`，片段 DOM 结构不完整。该参数还被 `problem.php`（强制显示样例/提示）、`submitpage.php`（隐藏文件上传控件、启用 AJAX 提交）、`api/submit.php`（提交后 `$statusURI .= "&spa"`）、`contestrank-oi.php`（`?spa&down` 去外壳下载）复用，语义混杂。
6. **轮询与动画天然冲突**：`auto_refresh.js` 用 `innerHTML` 直接改写单元格；若加入全局入场动画，每次轮询都会导致闪烁重放。
7. **玻璃效果性能隐患**：`css.php` 内联的 SVG `feGaussianBlur stdDeviation=50` + `feDisplacementMap` 液体玻璃滤镜，配合 `white.css` 的 `backdrop-filter: blur(4px)` 作用于 `.padding` 容器，在低配学生机与长表格上可能掉帧。

---

## 二、设计目标与原则

**目标**：在不重构、不引入前端框架、不触碰判题核心与数据库的前提下，让学院 OJ 具备"现代、前沿但不喧宾夺主"的动态体验，重点解决**页面跳转/切换的白屏与割裂感**。

**原则**：

- **渐进增强**：原生 CSS/浏览器 API 打底 → UMD 轻库增强 → 重型效果只用于展示页；任何一层失效都退回可用页面。
- **教学场景克制**：刷题、比赛、榜单是"高专注"场景，动效时长控制在 160–320ms，不遮挡内容、不自动播放声音；比赛时段提供"专注模式"降低动效。
- **性能优先于炫技**：只动画 `transform`/`opacity`；长列表用 `content-visibility`；尊重 `prefers-reduced-motion`、`prefers-reduced-data` 与低端设备。
- **不破坏安全与既有约定**：保留 CSRF 校验与 session、不改第三方资源目录、不改 `db.sql` / 判题核心、兼容现有 `?spa` 语义。
- **可访问性**：键盘焦点可见、动画不承载唯一信息、`aria-live` 用于结果状态播报。

---

## 三、总体技术路线（五层）

| 层 | 手段 | 依赖 | 作用 |
|---|---|---|---|
| L1 原生过渡层 | Cross-document **View Transitions API**、`@starting-style`、**Scroll-driven Animations** | 零依赖 | 让 PHP 多页应用获得接近 SPA 的切换体验，旧浏览器自动降级 |
| L2 导航加速层 | **Speculation Rules API**（prefetch/prerender）、bfcache、PJAX 片段切换 | 零依赖 + 少量 JS | 消除白屏、避免资源重复下载执行 |
| L3 加载反馈层 | 顶部进度条、骨架屏、按钮 loading、占位防 CLS | CSS + 少量 JS | 让"等待"可见且有序 |
| L4 组件微交互层 | 统一动效 token、ripple、FLIP/AutoAnimate、数字滚动、Toast | GSAP / Motion One / AutoAnimate（可选 UMD） | 让每个交互都有即时、细腻的反馈 |
| L5 性能底座 | 资源按需加载、`content-visibility`、动画只走合成层、降级开关 | 工程规范 | 保证"丝滑"而不是"更卡" |

---

## 四、具体优化点清单

> 每条给出：**位置**（精确到文件/DOM）、**做法**、**预期视觉效果**、**优先级**。P0 = 零风险可先行，P1 = 视觉收益高，P2 = 深度工程项。

### A. 页面过渡与跳转丝滑化（本方案核心）

#### A1 跨文档视图转换（零 JS 兜底）· P0
- **位置**：新增 `theme/css/motion.css`（由 `css.php` 引入）；`header.php` 的 `#page-header`、`#main` 加 `view-transition-name`。
- **做法**：`@view-transition { navigation: auto; }`；定义 `::view-transition-old(root)` 淡出 + `translateY(-8px) scale(.995)`，`::view-transition-new(root)` 从 `translateY(12px)` 淡入，约 280ms / `cubic-bezier(.22,1,.36,1)`；给固定导航单独命名使其**不参与**动画（避免闪烁）；`@media (prefers-reduced-motion: reduce)` 关闭。
- **预期视觉效果**：点击"题库 / 状态 / 比赛"时，旧内容整体轻微上移淡出、新内容自下方淡入，导航栏始终稳定不动；无白屏、无闪一下；Chrome/Edge 生效，Firefox/Safari 自动退化为普通跳转但功能无损。

#### A2 Speculation Rules 预渲染 · P2
- **位置**：`header.php` `<head>` 注入 `<script type="speculationrules">`。
- **做法**：对同源、安全的高频导航（`problemset.php`、`status.php`、`contest.php`、`problem.php?id=`）配置 `prerender`（eagerness: moderate，悬停触发），其余 `prefetch`；**排除** `logout.php`、`admin/`、`?spa`、下载链接、表单 action、外链。
- **预期视觉效果**：鼠标悬停在题目/菜单上即后台渲染完成，点击近乎"瞬时呈现"；配合 bfcache，浏览器后退/前进如同切换标签页。需监控服务器负载，比赛高峰可降级为 `prefetch`。

#### A3 PJAX / 片段化无刷新切换 · P2（工程主项）
- **位置**：`header.php`（现有 `?spa` 分支）、`footer.php`、`js.php`（CSRF 注入）、`css.php`；新增 `theme/js/navigation.js`、`theme/fragment-header.php` / `fragment-footer.php`（可选）。
- **现状依据**：`header.php:125` 的 `if (!isset($_GET['spa']))` 已具备"只输出内容片段"的雏形，且 `api/submit.php:304/484` 会向 `statusURI` 追加 `&spa`，说明项目原本预留了嵌入式导航路径；但 `footer.php` 无条件输出闭合标签与 `</body></html>`，片段 HTML 不闭合。
- **做法**：
  1. 把 `?spa` 规范化为**显式片段契约**（请求头 `X-OJ-Fragment: 1` 或 `?spa=1`），`header.php` 输出片段起始容器、`footer.php` 输出片段结束；完整页与片段页结构都自洽。
  2. 前端委托拦截同源 `<a>`（含分页、题面、比赛菜单、导航），`fetch` 片段 HTML → `history.pushState` → 用 `document.startViewTransition()` 把 `#main` 内容替换 → 更新 `<title>` 与导航 `active` 项 → **重新执行该页初始化**（MathJax/KaTeX 排版、ACE 编辑器、Semantic 下拉/复选框、ECharts 实例销毁重建）→ **重新注入 CSRF token**（现 `js.php` 的 `$("#csrf").load("csrf.php")` 需改为可重复调用的 `initCsrf()`）。
  3. `popstate` 支持前进/后退；表单 POST、文件上传、`logout.php`、`?spa&down` 下载、跨域/外链一律走原生跳转；失败回退到整页 `location.href`。
- **预期视觉效果**：站内导航不再整页白屏，导航条/登录态/滚动位置连续；切换过程 260–320ms 的淡入淡出；首次进入仍是可被爬虫与无 JS 环境访问的完整 HTML（不破坏 SEO 与可访问性）。
- **风险**：`?spa` 目前还控制 `problem.php` 的样例/提示显示、`submitpage.php` 的上传控件隐藏与 AJAX 提交、`contestrank-oi.php` 的去外壳下载，改造时必须逐页回归；CSRF 与 session 校验不能绕过（AGENTS.md 硬约束）。

#### A4 顶部进度条 + 骨架屏兜底 · P0
- **位置**：`header.php` 新增 `<div id="nav-progress">`；`motion.css` 定义样式；慢页面容器加 `.skeleton` 占位。
- **做法**：导航点击后 60ms 内出现 2px 主色渐变进度条（宽度按阶段 0→70→100%），内容就位后收尾淡出；题库/状态/题面/排行榜先渲染骨架块，数据就绪后淡入真实内容。
- **预期视觉效果**：任何点击都有即时反馈；慢查询时不出现"空白 + 突然跳出一大块"的跳动（CLS 显著下降）。

#### A5 提交 → 结果页的无割裂过渡 · P1
- **位置**：`theme/submitpage.php` 的 `do_submit()`（约 463 行）、`#Submit` / `#countDown`、`api/submit.php` 的 302 → `status.php`。
- **做法**：按钮切换为 loading（旋转环 + "提交中…" + 禁用防重复），成功后由视图转换切到状态页，并在新提交行上加高亮脉冲；已有 `submit.php?ajax` + `fresh_result()` 的 `?spa` 异步提交路径可复用为**不离开提交页**的直接反馈（成功后在页内展开结果卡片）。冷却倒计时由纯文字改为环形进度 + 数字。
- **预期视觉效果**：从"点击后整页白屏 → 状态页"变成"按钮态 → 平滑淡入 → 新行从顶部滑入并短暂高亮"，学生能明确感知"提交已被接收"。

#### A6 分页与筛选无刷新 · P2
- **位置**：`problemset.php` 上下两处 `.ui.pagination.menu`（约 107 / 205 行）、`status.php` 的 Top/Prev/Next（约 134 行）、`index.php` 新闻分页（约 65 行）、筛选 `<form>`。
- **做法**：走 A3 的片段通道，只替换表格 `tbody` + 分页区；行集合用 FLIP/AutoAnimate 做位移与错峰淡入；URL 与浏览器历史同步，刷新后仍可还原筛选条件。
- **预期视觉效果**：翻页时旧行轻微淡出、新行以 20–30ms 间隔依次淡入，页码指示平滑切换，页面不跳回顶部、不闪屏。

### B. 加载动效

| 编号 | 位置 | 做法 | 预期视觉效果 | 优先级 |
|---|---|---|---|---|
| B1 | `problemset.php` 表格、`status.php` `#result-tab`、`problem.php` `.md`、`contestrank*.php`、`userinfo.php` 图表位 | 骨架屏（shimmer 扫光，1.2s 循环，respect reduced-motion）+ 尺寸占位 | 内容加载时显示与真实布局同形的灰色块，就绪后 200ms 淡入，无布局跳动 | P0 |
| B2 | `index.php` 轮播 + `css/slide.css` | 在现有 `opacity 1s` 上叠加 Ken Burns 缓慢缩放（1.08→1.0）、切换时轻微模糊过渡；指示点改为带自动播放进度的胶囊条 | 首页轮播有"呼吸感"，5 秒切换不生硬；悬停暂停时进度条冻结 | P1 |
| B3 | `problem.php`（MathJax `tex-chtml.js` / KaTeX）、`showsource.php`（SyntaxHighlighter） | 公式/代码块渲染完成前用等高占位，完成后 `opacity` + `translateY(6px)` 淡入 | 公式不再"突然把页面撑开"，长题面阅读连续 | P1 |
| B4 | `auto_refresh.js` 与 `submitpage.php` 中的 `image/loader.gif` | 统一替换为 CSS 环形/三点脉冲 spinner（复用 `style.css` 现有 `spinner-icon-rotate`） | 等待态风格统一、可着色、无额外图片请求 | P0 |
| B5 | 登录/注册/修改/后台保存按钮 | 提交中 loading、成功 Toast、失败 shake | 每次表单操作都有明确即时反馈 | P1 |

### C. 全局组件微交互

| 编号 | 位置 | 做法 | 预期视觉效果 | 优先级 |
|---|---|---|---|---|
| C1 | `header.php` 的 `#menu`、`.item.active` | 服务端已输出 `active` class；在其下加一条 2px 主色指示条，用 FLIP/`transform` 在菜单项间滑动；hover 时背景渐显 + 图标轻微上浮 | 导航切换时指示条"滑"到新位置，强化当前所在位置；是"丝滑感"最直观的一处 | P0 |
| C2 | 全站 `.ui.button`（Semantic UI） | 统一 `::after` ripple + `:active` `scale(.97)`；`js.php` 中用 JS 给 `tr` 加 `active` class 的写法改为 CSS `:hover`（顺带解决 PJAX 后需重新绑定的问题） | 点击有涟漪与按压回弹；表格 hover 更跟手、少一次 JS 绑定 | P0 |
| C3 | `css/white.css` 的 `.padding` 玻璃卡片、`css.php` 的 SVG 液体玻璃滤镜 | 抽出统一动效 token（`--dur-fast:160ms` / `--dur-base:260ms` / `--dur-slow:420ms` / `--ease-out:cubic-bezier(.22,1,.36,1)` / `--ease-spring`）；容器入场用 `@starting-style` 或 `IntersectionObserver` + `.reveal`；液体玻璃滤镜仅首屏展示区启用，低配/`reduced-motion` 关闭 | 卡片有统一节奏的淡入上浮；玻璃质感保留但不再拖慢长表格滚动 | P0 |
| C4 | 全站区块 | Scroll-driven Animations：`animation-timeline: view()` 做区块随滚动淡入 + 轻微视差；长表格 `content-visibility:auto` + `contain-intrinsic-size` | 向下浏览时内容自然浮现，长榜单滚动稳定 60fps | P1 |
| C5 | `problem.php` 复制成功提示、提交/登录错误提示 | 由内联文字替换为右上角 Toast（滑入 240ms、停留 2s、淡出） | 反馈轻量、不破坏题面排版 | P1 |
| C6 | `include/init.php`（夜间模式自动切换已被注释）、`$OJ_CSS` 皮肤 | 皮肤切换用 `::view-transition` 交叉淡入；提供明/暗切换按钮 | 换肤是整体柔和过渡，不是瞬间反色 | P2 |

### D. 核心页面逐页优化

| 页面 | 位置 | 具体优化点 | 预期视觉效果 |
|---|---|---|---|
| 首页 | `theme/index.php` | 轮播（B2）；新闻表格、`本月之星`（⭐ 轻微脉冲 + 名次数字滚动）、最近比赛卡片 hover 抬升与阴影扩散；三栏区块错峰入场 | 学院门户有活力但不花哨，首屏 600ms 内完成编排 |
| 题库 | `theme/problemset.php` | 搜索框聚焦时宽度渐展 + 搜索图标旋转；标签显隐由直接改 `width:0` 改为 `max-width/opacity` 过渡；通过率进度条从 0 动画到目标百分比（现在静态 `style="width:X%"`）；表格行错峰淡入 | 筛选有"呼吸"，通过率像仪表一样填充，列表切换有节奏 |
| 题面 | `theme/problem.php` | 标题/标签组/按钮组错峰淡入；样例代码块复制按钮（现 `opacity .15s`）加成功勾选动画 + Toast；提示区 `.hint pre` 折叠改高度过渡；`#creator` 异步 `load("problem-ajax.php")` 用骨架占位；"提交/记录/统计"按钮图标微动 | 打开题面时信息分层浮现，复制样例有一次明确的"已复制"反馈 |
| 提交页 | `theme/submitpage.php` | ACE 容器缩放淡入；`reloadtemplate()` 切语言时代码模板淡入淡出（现直接替换）；提交按钮 loading + 环形冷却；`#reinfo` 测试运行结果网格用 AutoAnimate 展开；字号/主题按钮加按压反馈 | 写代码的界面更"跟手"，测试运行结果像卡片一样展开而非突然出现 |
| 状态页 | `theme/status.php`、`theme/conteststatus.php`、`auto_refresh.js` | 结果徽章状态变化用 FLIP + 颜色渐变（Pending→Compiling→Running→AC/WA）；新提交行从顶部滑入并高亮；AC 时徽章轻微弹跳/光晕（替换 `fancy()` 的整块 iframe + 音频，改为轻量粒子并默认静音）；**轮询更新禁用入场动画重放** | 判题过程"看得见"：颜色与文案平滑演化，AC 有一瞬庆祝感但不打断刷题 |
| 排行榜/统计 | `contestrank.php`、`contestrank-oi.php`、`conteststatistics.php` | 名次变动 FLIP 位移动画；分数/通过数数字滚动；ECharts 图表入场动画与 tooltip 跟随；`?spa&down` 下载按钮 loading；比赛期间"专注模式"一键降低动效 | 滚榜时行位置变化可读，数字变化有过程感，比赛时不被特效干扰 |
| 登录/注册 | `loginpage.php`、`registerpage.php` | 卡片随鼠标轻微 3D 倾斜（pointer 微交互，幅度 ≤ 3°）；输入框聚焦浮动标签 + 下划线展开；验证码图片刷新淡入；错误提示 shake | 学院门户第一印象现代、精致 |
| 用户中心 | `userinfo.php` | AC 数/提交数数字滚动、ECharts 渐入、通过题目网格错峰入场 | 个人成长数据有"被点亮"的感觉 |
| 后台 | `admin/` | 仅保留按钮 loading / Toast / 表格 hover / 保存成功反馈 | 管理效率优先，不引入装饰性动画 |

### E. 数据刷新与列表动画（OJ 特有约束）

- **位置**：`theme/auto_refresh.js`（`fresh_result()` 用 `innerHTML` 直接改 `row.cells[4/5/6]`）、`submitpage.php:352` 的同名函数、`conteststatus.php:160`、`status.php:171`；后端 `api/status-ajax.php` 已是增量端点，**无需改动**。
- **做法**：用 AutoAnimate / FLIP 做 diff 感知的局部更新——只让发生变化的单元格做 180ms 的颜色与文案交叉淡入，行本身不重放入场动画；新增行才使用滑入。轮询间隔（现 800ms 起、每次 ×1.5~2 递增）保持不变，避免增加服务器压力。
- **预期视觉效果**：状态页在判题过程中"静静演化"，不闪、不跳、不重复播放动画；这是与整页入场动画必须隔离的部分。

### F. 性能与"真丝滑"底座

1. **资源瘦身与按需加载**：`footer.php` 全站加载的 `Chart.min.js`、`css.php` 的 `morris.min.css` 据盘点未见绑定使用，改为按页引入；`tex-chtml.js`/`katex.js`/`echarts.min.js`/`markdown-it.min.js` 只在题面、统计、用户页加载；公共库加 `defer`、关键 CSS `preload`、字体 `font-display:swap`。
2. **长列表**：`status.php` / `problemset.php` / 排行榜表格加 `content-visibility:auto` 与 `contain-intrinsic-size`。
3. **动画规范**：只动 `transform`/`opacity`，`will-change` 克制使用，避免 `transition: all`（现 `white.css:15` 与 `submitpage.php:140` 均有）；统一由 `motion.css` 的 CSS 变量管理时长与缓动。
4. **防 CLS**：骨架屏/图片/公式/图表都预留尺寸，轮播图设 `aspect-ratio`。
5. **降级开关**：`prefers-reduced-motion: reduce` → 全部关闭，仅保留即时状态色变化；`prefers-reduced-data` / Save-Data → 关闭预渲染与自动轮播；提供"专注模式"（比赛时段或用户手动）关闭非必要动效。
6. **不触碰**：`ace/`、`bootstrap/`、`kindeditor/`、`highlight/`、`mergely/`、`src/core/`、`src/install/db.sql`、`api/` 的业务与安全逻辑；CSRF（`check_get_key.php` / `check_post_key.php`）与权限判定保持原样。

---

## 五、涉及文件与新增资源清单（供实施阶段使用）

**建议新增**（均位于 `src/web/theme/` 内，符合 AGENTS.md"前端改动优先在主题内"）：

```text
theme/css/motion.css          # 动效 token、view-transition、骨架屏、微交互、降级规则
theme/js/navigation.js        # 片段切换 / 进度条 / 历史 / 视图转换 / 片段契约
theme/js/motion.js            # 微交互初始化、AutoAnimate/FLIP、reduced-motion 守卫
theme/fragment-header.php     # 可选：片段模式起始（规范化 ?spa）
theme/fragment-footer.php     # 可选：片段模式结束（规范化 ?spa）
theme/vendor/                 # 可选：GSAP / Motion One / AutoAnimate 的 UMD 文件
```

**建议修改**（本次均不实施）：`css.php`（引入 motion.css）、`header.php`（speculationrules、`view-transition-name`、片段契约）、`footer.php`（片段闭合、脚本按需）、`js.php`（`initCsrf()` 可重复调用、tr hover 改 CSS、控制台 QQ 群 ASCII 与跑马灯清理）、`index.php`、`problemset.php`、`problem.php`、`submitpage.php`、`status.php`、`conteststatus.php`、`contestrank*.php`、`loginpage.php`、`registerpage.php`、`userinfo.php`、`auto_refresh.js`；行为/结构变化时同步 `docs/web-php-files.md`、`docs/technology-architecture.md`、`README.md`。

---

## 六、分阶段落地路径

| 阶段 | 内容 | 风险 | 可独立验收 |
|---|---|---|---|
| **P0（先行）** | A1 跨文档视图转换、A4 进度条/骨架屏、B1/B4 加载态、C1 导航指示条、C2 按钮与表格微交互、C3 动效 token 与降级、F 资源与 CLS 规范 | 极低，纯 CSS + 少量主题内 JS，不改业务逻辑 | Chrome/Edge 视图转换可见；Firefox 正常降级；`prefers-reduced-motion` 生效；CLS/INP 不劣化 |
| **P1（视觉收益）** | A5 提交过渡、B2/B3/B5、C4/C5、D 全站逐页微交互、E 轮询 diff 动画 | 中，触及多个视图文件，需逐页 `php -l` 与浏览器走通 | 首页/题库/题面/提交/状态/榜单逐页走查；状态轮询不闪烁 |
| **P2（深度丝滑）** | A2 预渲染、A3 PJAX 片段切换、A6 分页无刷新、C6 换肤过渡 | 较高，需规范化 `?spa` 契约、处理 CSRF 重注入与组件重初始化 | 全站导航无白屏；前进/后退正常；CSRF/提交/下载/比赛榜单回归通过 |

**验证方式（遵循 AGENTS.md）**：每个改动的 PHP 文件执行 `php -l <file>`；在部署实例上用浏览器手工走通登录 → 题库 → 题面 → 提交 → 状态轮询 → 比赛 → 排行榜 → 后台；分别在 Chrome（视图转换）、Firefox/Safari（降级）、开启系统"减少动态效果"（无障碍）三种环境走查；用 DevTools Performance 检查长表格滚动帧率与 CLS；比赛高峰期观察预渲染对 PHP-FPM 的影响。

---

## 七、风险与遗留问题

1. **`?spa` 语义混杂**：它同时承担"去外壳"（header/footer）、"显示样例/提示"（problem.php）、"启用 AJAX 提交、隐藏上传控件"（submitpage.php）、"去外壳下载"（contestrank-oi.php）；A3 规范化前必须逐项确认，建议**新增独立片段参数/请求头**而非复用 `?spa`。
2. **CSRF 与会话**：`js.php` 每页异步 `$("#csrf").load("csrf.php")`；片段切换后必须重新注入，否则所有 POST 表单被 `check_post_key.php` 拒绝。GET 类状态变更同样保留 `check_get_key.php`。
3. **第三方组件重初始化**：ACE、MathJax/KaTeX、ECharts、Semantic UI 下拉/复选框、Clipboard、SyntaxHighlighter 在片段替换后需销毁并重建，否则出现"编辑器不出现/公式不渲染/图表空白"。
4. **轮询页面禁止全局入场动画**（见 E），否则 800ms 起递增的轮询会持续重放动画。
5. **玻璃滤镜性能**：SVG `feDisplacementMap` + `backdrop-filter` 在低配学生机、长表格、比赛高峰可能掉帧，需实测并准备关闭开关。
6. **预渲染负载**：Speculation Rules 会对 PHP-FPM/MariaDB 产生额外请求，比赛期间应降级或限制范围。
7. **已有技术债**（沿用 `frontend-stack-inventory.md` 结论）：marked 0.7.0 用于渲染用户内容存在 XSS/ReDoS 风险，建议统一迁移到已在库中的 markdown-it 14.1.0；`jsmind`、Chart.js、morris.css、IE shim 为疑似死资产，清理前需在实例确认无动态加载路径。
8. **本方案不覆盖**：判题核心、数据库结构、后台管理重构、`admin/` 视觉重做、移动端 App；如需整体换 UI 框架或前后端分离，应先按 `tech-stack-assessment.md` 的"渐进现代化路径"另行评估。

---

## 八、工作报告（按 AGENTS.md 要求）

- **本次任务目标**：对项目做只读分析，总结技术栈/目录结构/核心模块并说明系统性质；以大学学院 OJ 为目标场景，输出一份聚焦"现代动态动画效果 + 页面跳转切换丝滑化"的前端优化方案（不修改代码）。
- **所做改动**：**未修改任何源代码、配置或数据**。仅新增本方案文档 `report/2026-11-17/frontend-motion-optimization-plan.md` 与配套工作报告 `report/2026-11-17/0909-readonly-analysis-and-motion-plan.md`。
- **涉及文件（只读核查）**：`README.md`、`AGENTS.md`、`docs/*.md`、`src/web/index.php`、根目录兼容入口、`pages/**`、`api/**`、`include/init.php`、`include/db_info.inc.php.example`、`theme/{header,footer,css,js,index,problemset,problem,status,submitpage,problemstatus}.php`、`theme/css/{style,slide,white}.css`、`theme/auto_refresh.js`、`src/install/db.sql`、`src/install/judge.conf`、`report/2026-11-17/` 下三份已有报告。
- **验证方式与结果**：全部为 Read / Grep / Glob / `ls` 只读操作，未运行构建、部署或任何写命令；核实了渲染链路、`?spa` 分支与复用点、CSRF 注入方式、轮询机制、资源体积与现有动效分布，结论与项目内已有报告一致。
- **遗留问题 / 后续建议**：见第七节；建议先落地 P0（零风险、收益立现），待用户确认视觉风格（学院蓝/科技感/极简）与是否允许引入 GSAP/AutoAnimate 等 UMD 库后，再进入 P1/P2 实施。
