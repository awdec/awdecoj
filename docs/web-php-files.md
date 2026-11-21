# Web PHP 文件说明

`src/web/` 是 PHP 站点根目录。当前项目保留基础 OJ 主干页面和后台管理功能。

> **2026-11-17 路由重组**：根目录转发壳已全部删除，浏览器 URL 即实现文件路径（`/pages/...`、`/api/...`），旧根目录 URL 已失效。全站链接、表单、AJAX、重定向均为根绝对路径；`theme/header.php` 输出 `<base href="/">` 兜底数据库内容（题面/公告）中的相对 `upload/`、`image/` 路径。入口引导：`include/db_info.inc.php → init.php` 定义 `OJ_ROOT` 并设置 `include_path`，pages/api 首个 require 用 `__DIR__`，其余用 `OJ_ROOT`。

## 用户与会话

| 文件 | 作用 |
|---|---|
| `pages/auth/loginpage.php`、`api/login.php`、`api/logout.php` | 登录与退出。 |
| `pages/auth/registerpage.php`、`api/register.php` | 用户注册。 |
| `pages/auth/modifypage.php`、`api/modify.php` | 资料与密码修改。 |
| `pages/auth/lostpassword.php`、`lostpassword2.php` | 邮件找回密码。 |
| `pages/auth/active.php`、`batch_register.php` | 账号激活、批量注册。 |
| `pages/user/userinfo.php` | 基础用户资料与提交统计（近一年提交日历）。 |
| `pages/user/online.php` | 在线用户列表。 |
| `api/session.php`、`api/vcode.php`、`api/csrf.php` | 会话、验证码和表单安全支持。 |
| `api/setlang.php`、`api/refresh-privilege.php` | 语言切换、权限刷新。 |

## 题库与提交

| 文件 | 作用 |
|---|---|
| `pages/problem/problemset.php`、`problem.php`、`problemstatus.php` | 题目列表、题面与单题统计。 |
| `pages/problem/category.php`、`portal.php` | 分类浏览、个人题目门户。 |
| `pages/submission/submitpage.php`、`api/submit.php` | 代码提交页面与提交处理。 |
| `pages/submission/status.php`、`api/status-ajax.php` | 提交状态列表和轮询。 |
| `pages/submission/ceinfo.php`、`reinfo.php` | 编译错误和运行结果详情。 |
| `pages/submission/showsource.php`、`showsource2.php`、`getsource.php`、`comparesource.php` | 源码查看与对比。 |
| `api/problem-ajax.php` | 题目 AJAX 端点。 |

## 比赛与排名

| 文件 | 作用 |
|---|---|
| `pages/contest/contest.php` | 比赛列表、详情。 |
| `include/contest-check.php` | 比赛权限检查（纯 include，无 URL）。 |
| `pages/contest/contestrank.php`、`contestrank-oi.php`、`contestrank.xls.php` | ACM、OI 榜单与导出。ACM 榜的 `TM`/`s_cmp` 成绩计算已抽到 `include/contest_rank_lib.php`。 |
| `include/contest_rank_lib.php` | ACM 赛制成绩计算共用库（纯 include，无 URL），被 `contestrank.php` 引用。 |
| `pages/contest/conteststatistics.php`、`recent-contest.php` | 比赛统计、近期比赛聚合。 |
| 比赛提交状态复用 `pages/submission/status.php?cid=...` | 无独立 conteststatus 入口。 |

## 其他页面与端点

| 文件 | 作用 |
|---|---|
| `index.php` | 主页（唯一保留在根目录的 PHP 入口）。不展示公告，仅轮播、本月之星（通过题数前三，名次依次以 🥇🥈🥉 标识）、近期比赛。 |
| `pages/misc/news.php` | 公告列表（导航栏入口，含分页）。 |
| `pages/misc/viewnews.php` | 公告详情。 |
| `pages/misc/fancy.php` | AC 动画页（iframe）。 |
| `api/service.php`、`api/lip.php`、`api/saasinit.php` | 内部 API、内网 IP 探测、SaaS 初始化。 |

## 渐进式前端重构新增文件（W0 / W1 / W2 起）

| 文件 | 作用 |
|---|---|
| `api/v1/session.php`、`api/v1/home.php` | B3 会话摘要与首页 DTO 端点（JSON，`private, no-store`）。 |
| `api/v1/submission.php?sid=`、`api/v1/submission-status-batch.php` | B4 单条/批量判题状态 DTO；旧 `api/status-ajax.php` 默认 CSV 文本协议不变。 |
| `api/v1/telemetry.php` | **G2** 遥测接收端点：POST JSON，事件/字段白名单 + 脱敏 + `request_id` + `ip_hash`，按天写 `var/telemetry/YYYY-MM-DD.jsonl`；405/403/400/503/200 语义、`private, no-store`、不引入 `cache_start.php`。 |
| `api/v1/problems.php` | **B5** ProblemListDTO 端点（GET，分页/筛选走 query）；复刻旧题目列表的筛选优先级、`page_cnt=50`、隐藏题规则与 AC/尝试状态，只返回纯文本字段。 |
| `api/v1/problem.php?id=` | **B6** ProblemDTO 端点（GET，`?id=1000`，D1 物理映射）；练习/比赛权限、私有题、NOIP 统计掩码、PDF 元信息与题面 sections 均由服务端判定。 |
| `var/telemetry/` | **G2** 运行时遥测 JSONL 目录（`.gitignore` 忽略，不入库）；须允许 PHP-FPM 运行用户写入，生产部署前评审属主与轮转。 |
| `include/frontend_v2.php` | 页面级灰度开关、Vite manifest loader、失败静默降级与遥测骨架。 |
| `include/frontend_v2.inc.php.example` | 开关配置模板；真实 `frontend_v2.inc.php` 不入库、默认全关。 |
| `include/home_dto.php` | HomeDTO / SessionDTO 构建层（收口旧首页直连 SQL 的统计与轮播探测）。 |
| `include/submission_dto.php` | SubmissionDTO 白名单、`visibility` 服务端判定与 `/api/v1` 统一响应/错误结构。 |
| `include/problem_list_dto.php` | **B5** ProblemListItem / ProblemListDTO / PageMeta 纯函数层与查库 build；复刻旧列表的 SQL 分发与权限追加，不消费 `$view_problemset` 的拼好 HTML 行。 |
| `include/problem_dto.php` | **B6** ProblemDTO 纯函数层与查库 build；`description/input/output` 为 markdown 源码、`hint` 经 `bbcode_to_html()` 标记 `html_sanitized`，`stats_masked` 表达 NOIP 统计隐藏。 |
| `theme/index_v2.php` | `frontend_v2.home` 命中时的新版首页模板；首屏服务端输出，Vue 只做交互岛屿。 |
| `theme/index.php` | 首页旧模板；开头新增开关分支，命中时 `require index_v2.php` 并 `return`，不命中时输出与旧版逐字节一致。 |
| `theme/problem/problemset_v2.php` | **B5** `frontend_v2.problemset` 命中时的新版题目列表模板；首屏服务端输出筛选栏 / 表格 / 分页 / 空态，无 JavaScript 时仍可读；320px 表格转摘要卡片。 |
| `theme/problem/problemset.php` | 题目列表旧模板；首个 PHP 块新增开关分支，不命中时输出与旧版逐字节一致。 |
| `theme/problem/problem_v2.php` | **B6** `frontend_v2.problem` 命中时的新版题目详情模板；任何输出前等价复刻 `statement_pdf=1` 的 PDF 直出，首屏以 `<pre>` 纯文本输出题面，前端增强走 `marked`/`markdown-it` → `DOMPurify` → `DOMParser` → `DocumentFragment`。 |
| `theme/problem/problem.php` | 题目详情旧模板；首个 PHP 块新增开关分支（在 PDF 直出之前），不命中时输出与旧版逐字节一致。 |
| `static/app/` | 前端构建产物目录（`manifest.json` + 内容 hash 的 JS/CSS）；按版本保留上一稳定版以支持回滚，不手工修改。 |
| `frontend/` | 构建期工程（Node 22 + Vite 多入口 + TypeScript），**不是 Web 运行时代码**；`node_modules/` 不部署。 |

约束与门禁见 [前端重构分批落地计划](frontend-modernization-batches.md)、[部署说明](deployment.md#前端构建产物b1-起)、
[W0/W1 资产索引](w0-baseline/README.md)。源码改动后必须重新 `npm run build` 再灰度，
否则会出现「注入了路径但产物仍是旧占位版」；`docs/w0-baseline/scripts/verify-w1.py` 的 T7 已校验产物内容，
W2 起 `docs/w0-baseline/scripts/verify-w2.py` 的 T7 进一步按 B5/B6 入口分 chunk 校验注入产物有效性
（Vite 会 minify 局部标识符，故只断言稳定的字符串字面量与全局 API 名）。

## 后台与公共资源

- `admin/`：后台管理，按功能域分子目录（2026-11-17 整理）：
  - `admin/problem/`：题目管理（列表、新增、编辑、删除、测试数据、题面/数据下载、重判、FPS 导入/导出）。导入页 `problem_import.php` + 处理 `problem_import_xml.php` 支持 .xml 或根目录含 .xml 的 .zip；导出页 `problem_export.php` + 生成 `problem_export_xml.php` 按连续/离散题号导出 FPS xml（含测试数据、图片 base64、各语言首份 AC 标程、prepend/template/append、SPJ/TPJ 源码），比赛列表另有按比赛一键导出（`?cid=` + getkey）。
  - `admin/user/`：用户与权限（列表、新增、导入、启用/停用、改密、权限增删查，含导入模板 `users.csv`）。
  - `admin/news/`：公告管理（列表、新增、编辑、启用/停用）。
  - `admin/contest/`：比赛管理（列表、新增、编辑，编辑页含起止时间/标题/密码/子网/语言/题目/私有用户等全部属性，2026-11-17 补）。
  - 根目录保留框架与公共页：`index.php`（框架集）、`menu2.php`（菜单）、`help.php`（导航）、`admin-header.php`（公共头，按脚本深度计算 `$admin_path_fix`）、`ajax.php`（内联编辑接口）、`setmsg.php`（跑马灯公告）、`kindeditor.php`（富文本引入）。
  - 注意：后台 URL 即文件路径，子目录页面的 URL 形如 `admin/problem/problem_list.php`；旧平铺 URL 已失效。后台指向前台的链接已改为 `/pages/...`、`/api/...` 绝对路径。
- `include/`：数据库、配置、权限、缓存和公共函数（纯 PHP 库 + QQWry.Dat）。
- `theme/`：唯一主题。框架层留根目录（`header.php`、`footer.php`、`css.php`、`js.php`、`error.php`、`index.php`、`pagination.php`），页面模板按功能域分子目录：`problem/`、`contest/`、`submission/`、`user/`、`auth/`、`misc/`（2026-11-17 整理）。模板仅被 `require` 引入，无直接 URL。静态资源归位 `css/`、`js/`、`fonts/`。
  - `pagination.php`：统一分页组件（2026-11-17）。问题列表、比赛列表、状态页（含比赛状态）共用，置于页面底部；页号按与当前页差值 ±1/±2/±4/±8 二倍倍增生成，另含首/末页与"跳转到第 N 页"输入框。调用前设 `$page`、`$view_total_page`、`$pagination_base`（以 `?` 或 `&` 结尾的 URL 前缀）。状态页由原 `top/prevtop` 游标分页改为页码分页（COUNT + `LIMIT offset,50`）。三处总页数均按筛选后的结果计数（COUNT 与列表查询同 WHERE）；比赛列表关键词搜索改为 GET 以便分页链接携带，`?my` 与关键词可叠加。
    - 2026-11-18 增补 `$pagination_total_unknown`：置 true 时只渲染首/上/下页与当前页码，不渲染总页数、末页与跳转框（总数不可知，不能猜）。2026-11-19 状态页窗口化后不再置位（窗口内计数恒精确），组件保留该可选能力，其余页面不传该变量、行为不变。
    - 2026-11-19 状态页窗口化（产品决策）：`pages/submission/status.php` 仅考虑最新 10000 条提交（`solution_id > MAX(solution_id)-10000`，含 cid/uid/pid 全部视图），更早数据保留在库中但不在前端展示；页面提示「仅显示最新 10000 条提交」。窗口内任何过滤均为有界小扫描，计数直接 COUNT 即精确毫秒级，SWR 文件缓存/分块/封顶计数与 cron 预热不再被状态页使用（`status-count-warm.php` 与 `my_func` 中分块函数保留，预热 cron 行在现有实例已注释暂停）。
- `pages/`、`api/`：用户页面实现与表单/AJAX 端点（URL 即路径）。
- `static/`：项目自有 JS/CSS/字体；`vendor/`：第三方 PHP/JS 库。
- `ace/`：代码编辑器。
- `kindeditor/`：后台富文本编辑器。
- `mergely/`：源码对比页面资源。
- `bootstrap/`：仅存 `css/`（BS 2.0.1，被 `static/css/hoj.css`、`dark.css` @import，后台样式链）与 `img/`（其 glyphicons）；`js/` 已删（零引用）。
- `image/`、`upload/`、`lang/`：站点资源、上传目录和语言文本。

已移除训练、成员、获奖、打卡、画像、推荐、AI 与外部平台同步页面。SAE 遗留（`sae_app_wizard.xml`、`config.yaml`、`test.lst`、`service.html`）已于 2026-11-17 删除。