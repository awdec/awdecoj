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
| `pages/user/userinfo.php` | 基础用户资料与提交统计（近一年提交日历）；头像下方展示成就（比赛前三 🥇🥈🥉 + 比赛编号 + 第一名/第二名/第三名，链接到 ACM 榜；月度之星「XXXX年X月之星」+ 奖牌），数据来自 `achievement` 表。 |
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
| `pages/contest/contestrank.php`、`contestrank-oi.php`、`contestrank.xls.php` | ACM、OI 榜单与导出。ACM 榜的 `TM`/`s_cmp` 成绩计算已抽到 `include/contest_rank_lib.php`，与成就结算脚本共用。 |
| `include/contest_rank_lib.php` | ACM 赛制成绩计算共用库（纯 include，无 URL），被 `contestrank.php` 与 `src/install/settle.php` 引用。 |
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
- `pages/`、`api/`：用户页面实现与表单/AJAX 端点（URL 即路径）。
- `static/`：项目自有 JS/CSS/字体；`vendor/`：第三方 PHP/JS 库。
- `ace/`：代码编辑器。
- `kindeditor/`：后台富文本编辑器。
- `mergely/`：源码对比页面资源。
- `bootstrap/`：仅存 `css/`（BS 2.0.1，被 `static/css/hoj.css`、`dark.css` @import，后台样式链）与 `img/`（其 glyphicons）；`js/` 已删（零引用）。
- `image/`、`upload/`、`lang/`：站点资源、上传目录和语言文本。

已移除训练、成员、获奖、打卡、画像、推荐、AI 与外部平台同步页面。SAE 遗留（`sae_app_wizard.xml`、`config.yaml`、`test.lst`、`service.html`）已于 2026-11-17 删除。