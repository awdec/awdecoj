# src/web 目录整理方案

> **更新（2026-11-17 晚）**：本方案已全部执行完毕，且 URL 策略经用户确认改为**直接启用新 URL**：根目录转发壳全部删除（仅留 `index.php`），浏览器 URL 即 `/pages/...`、`/api/...` 实现路径，旧根目录 URL 失效。全站链接/表单/AJAX/重定向改为根绝对路径；`theme/header.php` 增加 `<base href="/">` 兜底数据库内容中的相对资源路径；`include/init.php` 定义 `OJ_ROOT` 并设置 `include_path`，pages/api 引导 require 改为 `__DIR__`/`OJ_ROOT`。下文"保留兼容壳"的表述（§二.4、§5.1）已被此决定取代。
>
> **更新（2026-11-17）**：模板部分已另行完成合并——`template/syzoj/` 与 `template/bs3/` 已整合为唯一主题目录 `src/web/theme/`，`bs3` 共享资源并入后删除，`$OJ_TEMPLATE` 多主题切换机制一并移除。下文涉及 `template/syzoj/`、`template/bs3/` 的表述以 `theme/` 为准。

## 一、现状问题

当前 `src/web/` 根目录有 58 个 PHP 文件，入口页面、表单处理、AJAX 端点、OAuth 回调和工具脚本混杂在一起。
`include/` 目录同时存放 PHP 库文件、JS 库、CSS 和字体，职责不清。
`template/syzoj/` 顶层和子目录有同名资源，但并非每对文件都是相同副本，清理前必须比较内容和实际引用。
`bootstrap/` 是混合遗留目录（CSS 为 Bootstrap 2.0.1，JS 为 Bootstrap 3.4.1），且仍被后台和公共 CSS 引用；`highlight/`、`sqlite/` 也仍被当前主题使用。

## 二、整理原则

1. **按功能域分目录**，而非按文件类型平铺。
2. **入口页面、表单处理器、API 端点分离**，便于路由理解和权限控制。
3. **第三方库归入 `vendor/`**，与项目自有代码隔离。
4. **保持旧 URL 不变**——所有已迁移的根目录 PHP 文件都保留同名转发壳，或使用 nginx 的内部 rewrite；不使用 301 将浏览器跳转到新目录。当前模板大量使用相对链接、表单 action、iframe 和 AJAX 路径，改变可见 URL 会导致它们解析到错误目录。
5. **先改引用，再移动文件**——PHP include、模板资源、CSS 内的 `url()`/`@import`、OAuth 回调地址都必须纳入同一迁移批次。

## 三、目标目录结构

```
src/web/
├── index.php                      # 主页（不动）
├── favicon.ico                    # 站点图标（不动）
├── robots.txt                     # 爬虫规则（不动）
├── 404.html                       # 404 页面（不动）
├── *.php                          # 兼容入口：保留原 URL，仅 require 对应新文件
│
├── pages/                         # 用户页面实现（仍通过根目录 URL 访问）
│   ├── auth/                      # 认证相关
│   │   ├── loginpage.php
│   │   ├── registerpage.php
│   │   ├── modifypage.php
│   │   ├── lostpassword.php
│   │   ├── lostpassword2.php
│   │   ├── batch_register.php
│   │   ├── active.php
│   │   ├── login_qq.php            # OAuth 回调
│   │   ├── login_weibo.php         # OAuth 回调
│   │   └── login_renren.php        # OAuth 回调
│   ├── problem/                   # 题目相关
│   │   ├── problem.php
│   │   ├── problemset.php
│   │   ├── problemstatus.php
│   │   ├── category.php
│   │   └── portal.php
│   ├── contest/                   # 比赛相关
│   │   ├── contest.php
│   │   ├── contestrank.php
│   │   ├── contestrank2.php
│   │   ├── contestrank3.php
│   │   ├── contestrank4.php
│   │   ├── contestrank5.php
│   │   ├── contestrank-oi.php
│   │   ├── contestrank.xls.php
│   │   ├── conteststatistics.php
│   │   ├── recent-contest.php
│   ├── submission/                # 提交与源码查看
│   │   ├── submitpage.php
│   │   ├── status.php
│   │   ├── showsource.php
│   │   ├── showsource2.php
│   │   ├── comparesource.php
│   │   ├── ceinfo.php
│   │   ├── reinfo.php
│   │   └── getsource.php
│   ├── user/                      # 用户信息
│   │   ├── userinfo.php
│   │   ├── online.php
│   └── misc/                      # 其他页面
│       ├── viewnews.php
│       ├── fancy.php
│       └── skeleton.php
│
├── api/                           # 表单处理 & AJAX 端点
│   ├── login.php
│   ├── logout.php
│   ├── register.php
│   ├── modify.php
│   ├── submit.php
│   ├── setlang.php
│   ├── refresh-privilege.php
│   ├── saasinit.php
│   ├── problem-ajax.php
│   ├── status-ajax.php
│   ├── download.php
│   ├── export_ac_code.php
│   ├── vcode.php
│   ├── csrf.php
│   ├── service.php
│   ├── lip.php
│   └── session.php                 # iframe / 内网 IP 会话端点
│
├── admin/                         # 后台管理（2026-11-17 已按功能域细分）
│   ├── index.php / menu2.php / help.php / admin-header.php
│   ├── ajax.php / setmsg.php / kindeditor.php
│   ├── problem/                   # 题目管理（含 rejudge.php）
│   ├── user/                      # 用户与权限（含 users.csv 模板）
│   ├── news/                      # 公告管理
│   └── contest/                   # 比赛管理
│
├── include/                       # PHP 公共库
│   ├── db_info.inc.php            # 主配置（被 .gitignore 忽略）
│   ├── db_info.inc.php.example
│   ├── init.php
│   ├── pdo.php
│   ├── const.inc.php
│   ├── my_func.inc.php
│   ├── memcache.php
│   ├── cache_start.php
│   ├── cache_end.php
│   ├── login-hustoj.php
│   ├── login-ldap.php
│   ├── login-discuz.php
│   ├── login-moodle.php
│   ├── csrf_check.php
│   ├── set_get_key.php
│   ├── set_post_key.php
│   ├── check_get_key.php
│   ├── check_post_key.php
│   ├── setlang.php
│   ├── bbcode.php
│   ├── base64.php
│   ├── curl.php
│   ├── problem.php
│   ├── contest_solutions.php
│   ├── contest-check.php          # 从根目录移入
│   ├── profile.php
│   ├── email.class.php
│   ├── iplocation.php
│   ├── online.php
│   ├── logger.php
│   ├── backup.php
│   ├── simple_html_dom.php
│   └── QQWry.Dat                 # IP 归属地数据，保留原位置
│
├── vendor/                        # 第三方库（从各处汇集）
│   ├── phpmailer/
│   │   ├── PHPMailer.php          # 从 include/ 移入
│   │   ├── SMTP.php
│   │   └── Exception.php
│   ├── jquery/
│   │   └── jquery-latest.js       # 从 include/ 移入；主题内置版本暂保留
│   ├── flot/
│   │   └── jquery.flot.js         # 从 include/ 移入
│   └── misc/
│       ├── jquery.tablesorter.js  # 从 include/ 移入
│       └── wz_jsgraphics.js
│
├── static/                        # 项目自有静态资源
│   ├── js/
│   │   ├── ceinfo.js              # 从 include/ 移入
│   │   ├── reinfo.js
│   │   ├── checksource.js
│   │   ├── sortTable.js
│   │   ├── underlineTranslation.js
│   │   ├── base64.js
│   │   ├── md5-min.js
│   │   └── pie.js
│   ├── css/
│   │   ├── hoj.css                # 从 include/ 移入
│   │   ├── dark.css
│   │   └── gcode.css
│   └── fonts/
│       └── Vera.ttf               # 从 include/ 移入
│
├── lang/                          # 语言包（不动）
│   └── *.php
│
├── theme/                         # 唯一主题（原 template/syzoj，已合并 bs3 共享资源）
│
├── ace/                           # ACE 编辑器（不动）
├── kindeditor/                    # 富文本编辑器（不动）
├── mergely/                       # 代码对比工具（不动）
├── highlight/                     # SyntaxHighlighter（题目、源码、CE 页面使用）
├── sqlite/                        # SQLite WASM（提交页使用）
│
├── image/                         # 站点图片（不动）
├── upload/                        # 用户上传（不动，被 .gitignore 忽略）
│
├── config.yaml                    # 部署配置
├── service.html                   # 静态服务页
├── gpl-2.0.txt                    # 许可证
├── sae_app_wizard.xml             # SAE 配置（历史遗留）
└── test.lst                       # 测试数据列表
```

## 四、逐文件迁移清单

### 4.1 根目录 → `pages/` 子目录

| 原路径 | 目标路径 | 分类 |
|--------|----------|------|
| `loginpage.php` | `pages/auth/loginpage.php` | 认证入口 |
| `registerpage.php` | `pages/auth/registerpage.php` | 认证入口 |
| `modifypage.php` | `pages/auth/modifypage.php` | 认证入口 |
| `lostpassword.php` | `pages/auth/lostpassword.php` | 认证入口 |
| `lostpassword2.php` | `pages/auth/lostpassword2.php` | 认证入口 |
| `batch_register.php` | `pages/auth/batch_register.php` | 认证入口 |
| `active.php` | `pages/auth/active.php` | 认证处理 |
| `login_qq.php` | `pages/auth/login_qq.php` | QQ OAuth 回调 |
| `login_weibo.php` | `pages/auth/login_weibo.php` | 微博 OAuth 回调 |
| `login_renren.php` | `pages/auth/login_renren.php` | 人人 OAuth 回调 |
| `problem.php` | `pages/problem/problem.php` | 题目页面 |
| `problemset.php` | `pages/problem/problemset.php` | 题目页面 |
| `problemstatus.php` | `pages/problem/problemstatus.php` | 题目页面 |
| `category.php` | `pages/problem/category.php` | 题目页面 |
| `portal.php` | `pages/problem/portal.php` | 题目页面 |
| `contest.php` | `pages/contest/contest.php` | 比赛页面 |
| `contestrank.php` | `pages/contest/contestrank.php` | 比赛页面 |
| `contestrank2.php` | `pages/contest/contestrank2.php` | 比赛页面 |
| `contestrank3.php` | `pages/contest/contestrank3.php` | 比赛页面 |
| `contestrank4.php` | `pages/contest/contestrank4.php` | 比赛页面 |
| `contestrank5.php` | `pages/contest/contestrank5.php` | 比赛页面 |
| `contestrank-oi.php` | `pages/contest/contestrank-oi.php` | 比赛页面 |
| `contestrank.xls.php` | `pages/contest/contestrank.xls.php` | 比赛导出 |
| `conteststatistics.php` | `pages/contest/conteststatistics.php` | 比赛页面 |
| `recent-contest.php` | `pages/contest/recent-contest.php` | 比赛页面 |
| `submitpage.php` | `pages/submission/submitpage.php` | 提交页面 |
| `status.php` | `pages/submission/status.php` | 提交页面 |
| `showsource.php` | `pages/submission/showsource.php` | 源码查看 |
| `showsource2.php` | `pages/submission/showsource2.php` | 源码查看 |
| `comparesource.php` | `pages/submission/comparesource.php` | 源码查看 |
| `ceinfo.php` | `pages/submission/ceinfo.php` | 结果查看 |
| `reinfo.php` | `pages/submission/reinfo.php` | 结果查看 |
| `getsource.php` | `pages/submission/getsource.php` | 源码查看 |
| `userinfo.php` | `pages/user/userinfo.php` | 用户页面 |
| `online.php` | `pages/user/online.php` | 用户页面 |
| `viewnews.php` | `pages/misc/viewnews.php` | 其他页面 |
| `fancy.php` | `pages/misc/fancy.php` | 其他页面 |
| `skeleton.php` | `pages/misc/skeleton.php` | 开发骨架 |

### 4.2 根目录 → `api/`

| 原路径 | 目标路径 | 分类 |
|--------|----------|------|
| `login.php` | `api/login.php` | POST 处理 |
| `logout.php` | `api/logout.php` | POST 处理 |
| `register.php` | `api/register.php` | POST 处理 |
| `modify.php` | `api/modify.php` | POST 处理 |
| `submit.php` | `api/submit.php` | POST 处理 |
| `setlang.php` | `api/setlang.php` | POST 处理 |
| `refresh-privilege.php` | `api/refresh-privilege.php` | POST 处理 |
| `saasinit.php` | `api/saasinit.php` | POST 处理 |
| `problem-ajax.php` | `api/problem-ajax.php` | AJAX 端点 |
| `status-ajax.php` | `api/status-ajax.php` | AJAX 端点 |
| `download.php` | `api/download.php` | 文件下载 |
| `export_ac_code.php` | `api/export_ac_code.php` | 文件导出 |
| `vcode.php` | `api/vcode.php` | 验证码 |
| `csrf.php` | `api/csrf.php` | CSRF 令牌 |
| `service.php` | `api/service.php` | 内部 API |
| `lip.php` | `api/lip.php` | 内网 IP 探测 |
| `session.php` | `api/session.php` | iframe 会话与内网 IP 端点 |

### 4.3 根目录 → `include/`

| 原路径 | 目标路径 | 说明 |
|--------|----------|------|
| `contest-check.php` | `include/contest-check.php` | 被比赛页面 include |

### 4.4 `include/` → `vendor/`

| 原路径 | 目标路径 | 说明 |
|--------|----------|------|
| `include/PHPMailer.php` | `vendor/phpmailer/PHPMailer.php` | 第三方邮件库 |
| `include/SMTP.php` | `vendor/phpmailer/SMTP.php` | 第三方邮件库 |
| `include/Exception.php` | `vendor/phpmailer/Exception.php` | 第三方邮件库 |
| `include/jquery-latest.js` | `vendor/jquery/jquery-latest.js` | 第三方 JS |
| `include/jquery.flot.js` | `vendor/flot/jquery.flot.js` | 第三方 JS |
| `include/jquery.tablesorter.js` | `vendor/misc/jquery.tablesorter.js` | 第三方 JS |
| `include/vue2.min.js` | 已删除（2026-11-17，唯一消费页 langmask.html 移除后清理） | 第三方 JS |
| `include/wz_jsgraphics.js` | `vendor/misc/wz_jsgraphics.js` | 第三方 JS |

`include/email.class.php` 目前以同目录相对路径加载 PHPMailer、SMTP 与 Exception；迁移这三个文件时，必须同步改为基于 `OJ_ROOT` 的 `vendor/phpmailer/` 路径。`simple_html_dom.php` 暂留在 `include/`，因为多个后台抓题页面直接引用它。

### 4.5 `include/` → `static/`

| 原路径 | 目标路径 | 说明 |
|--------|----------|------|
| `include/ceinfo.js` | `static/js/ceinfo.js` | 项目自有 JS |
| `include/reinfo.js` | `static/js/reinfo.js` | 项目自有 JS |
| `include/checksource.js` | `static/js/checksource.js` | 项目自有 JS |
| `include/sortTable.js` | `static/js/sortTable.js` | 项目自有 JS |
| `include/underlineTranslation.js` | `static/js/underlineTranslation.js` | 项目自有 JS |
| `include/base64.js` | `static/js/base64.js` | 项目自有 JS |
| `include/md5-min.js` | `static/js/md5-min.js` | 项目自有 JS |
| `include/pie.js` | `static/js/pie.js` | 项目自有 JS |
| `include/hoj.css` | `static/css/hoj.css` | 项目自有 CSS |
| `include/dark.css` | `static/css/dark.css` | 项目自有 CSS |
| `include/gcode.css` | `static/css/gcode.css` | 项目自有 CSS |
| `include/Vera.ttf` | `static/fonts/Vera.ttf` | 字体文件 |

### 4.6 当前必须保留的目录

| 目录 | 文件数 | 说明 |
|------|--------|------|
| `bootstrap/` | 9 | `static/css/hoj.css` 仍 `@import` 其中的 `bootstrap.css`（后台 admin-header 加载 hoj.css）；原 `admin/admin.css` 已删除（2026-11-17，零引用死文件）；其中 CSS/JS 版本混杂，暂不删除 |
| `highlight/` | 50 | `template/syzoj/problem.php`、`showsource.php`、`ceinfo.php` 使用 SyntaxHighlighter |
| `sqlite/` | 6 | `template/syzoj/submitpage.php` 加载 `sqlite/sqlite3.js` |

### 4.7 同名资源的核验与清理

已按内容校验过的同名资源如下。仅“内容相同”的文件可以在确认无直接引用后合并；内容不同的文件不得直接删除。

| 顶层文件 | 子目录副本 | 建议 |
|----------|-----------|------|
| `jquery.min.js` | `js/jquery.min.js` | 内容相同；确认无引用后可统一保留 `js/` 版本 |
| `bootstrap.min.js` | `js/bootstrap.min.js` | 内容相同；确认无引用后可统一保留 `js/` 版本 |
| `tex-chtml.js` | `js/tex-chtml.js` | 内容相同；确认无引用后可统一保留 `js/` 版本 |
| `css/auto-render.min.js` | `js/auto-render.min.js` | 内容相同；应移动到 `js/` 并更新引用 |
| `katex.min.css` | `css/katex.min.css` | 内容不同，保留并确认各自版本与引用 |
| `semantic.min.css` | `css/semantic.min.css` | 内容不同，保留并确认各自版本与引用 |
| `scrollboard.js` | `js/scrollboard.js` | 内容不同，保留并确认各自版本与引用 |
| `css/Chart.min.js` | （无副本） | JS 文件误放在 `css/`；移动到 `js/` 时更新页脚引用 |
| `css/katex.js` | `js/katex.min.js` | 文件内容不同；不作为重复文件处理 |
| `css/semantic.min.js` | （无副本） | JS 文件误放在 `css/`；移动到 `js/` 时更新页脚引用 |

## 五、迁移注意事项

### 5.1 URL 兼容性

迁移后的实现文件不能直接作为新的公开 URL。当前页面存在大量相对的导航链接、表单 action、资源路径、`$.load()`、iframe 和 OAuth 回调；例如从 `/pages/auth/loginpage.php` 请求 `login.php` 会解析为 `/pages/auth/login.php`，而不是预期的 `/login.php`。

**推荐方案：根目录兼容壳**

根目录保留原文件名，内容仅转发到新实现，例如：

```php
<?php require __DIR__ . '/pages/problem/problemset.php';
```

这会保持浏览器地址、POST 方法、相对 URL 和既有 OAuth 回调不变。`session.php`、`vcode.php`、`csrf.php`、下载端点等直接面向浏览器的接口也必须保留兼容壳。

如使用 nginx，只能使用不改变浏览器地址的**内部 rewrite**；不得对表单和 API 使用 301/302 重定向。待所有前端链接改为根路径或绝对 URL 并完成回归测试后，才可考虑移除兼容壳。

### 5.2 include 路径更新

移动文件后，所有 `require`/`include` 语句中的相对路径需要更新。建议在公共初始化文件中定义站点根目录常量，并统一使用它：

```php
// 在 include/init.php 中定义一次
define('OJ_ROOT', dirname(__DIR__));

// 任意层级页面均使用同一写法
require OJ_ROOT . '/include/db_info.inc.php';
```

需要特别处理：根目录页面对 `contest-check.php` 的直接 `require`、`include/contest_solutions.php` 对它的引用，以及 `email.class.php` 对 PHPMailer 三文件的引用。

### 5.3 模板中的资源引用

`css.php` 和 `js.php` 主要加载主题资源；`include/` 下的资源实际由多个模板和后台页面直接引用。迁移到 `static/`/`vendor/` 时，需全局替换并逐页验证至少以下类别：

- `theme/header.php` 的 `include/jquery-latest.js`；
- 登录、提交、榜单和比赛模板对 `md5-min.js`、`checksource.js`、`base64.js`、`sortTable.js`、`jquery.tablesorter.js` 的引用；
- 后台页面对 `jquery-latest.js`、`jquery.flot.js`、`hoj.css` 的引用；
- `vcode.php` 对 `include/Vera.ttf` 的引用。

`hoj.css` 移到 `static/css/` 后，其 `@import ../bootstrap/...` 的相对路径会失效，必须改为能定位根目录 `bootstrap/` 的路径；若日后迁移 Bootstrap，再一并改为新资源路径。

为兼容外部书签、缓存页面和未覆盖的旧调用，`include/` 中原有 JS、CSS、字体及 PHPMailer 文件名保留为指向新位置的符号链接；新代码只使用 `static/` 或 `vendor/` 路径。

### 5.4 建议分阶段执行

1. **准备阶段**：建立 `OJ_ROOT`，列出并替换所有 PHP、模板、CSS 和配置中的旧路径；为 OAuth 回调、`session.php`、验证码、下载端点建立回归用例。
2. **第一阶段**：移动 `contest-check.php` 等纯 include 文件；同步修正所有 PHP include。
3. **第二阶段**：迁移 JS/CSS/字体与第三方库，完成全局引用替换；保留 `bootstrap/`、`highlight/`、`sqlite/`。
4. **第三阶段**：迁移 API、OAuth 回调和用户页面实现；每个旧根目录 PHP 都保留兼容壳，浏览器仍使用旧 URL。
5. **第四阶段**：在功能、登录、提交、比赛、后台、源码高亮和 SQLite 本地运行测试通过后，再按实际引用清理内容相同的资源。不得将当前 `bootstrap/`、`highlight/`、`sqlite/` 作为本次直接删除项。

## 六、执行结果（2026-11-17 晚，路由重组轮）

1. **theme/ 模板分子目录**：框架层（header/footer/css.php/js.php/error/index）留根目录；页面模板移入 `problem/`、`contest/`、`submission/`、`user/`、`auth/`、`misc/`，全部 require 引用同步更新。模板无直接 URL，无路由影响。
2. **theme/ 静态资源归位**：`Chart.min.js`、`semantic.min.js` 从 css/ 移入 js/；根层 `bootstrap.min.js`、`clipboard.min.js`、`auto_refresh.js` 移入 js/，`bootstrap.min.css`（字体 url 同步改 `../fonts/`）、`bootstrap-theme.min.css` 移入 css/；根层 `jquery.min.js` 与 js/ 版 md5 相同，删根层副本，admin 引用改指 js/。Google Fonts ttf 统一归 fonts/（css/ 同名副本 md5 相同，删除；Exo/latin.css 的 url 改 `../fonts/`）。
3. **死文件删除（三重验证零引用）**：KaTeX 字体两批（`theme/fonts/KaTeX_*`、`theme/css/fonts/`）、`theme/mathjax.css`（MathJax v2 遗留）、`theme/css/latin-ext.css`、`theme/fonts/icons.ttf`（与 css/icons.ttf 重复，semantic 用 css/ 版）、死模板 `theme/contest/contestrank-team.php`（零引用且 nav.php 缺失）、`bootstrap/js/`、SAE 遗留 `sae_app_wizard.xml`/`config.yaml`/`test.lst`/`service.html`、`src/core/judge_client/getindocker.sh`（Docker 测试脚本，范围外）。`bootstrap/img/` 被 BS2 CSS url() 引用，保留；`white.css`/`kawai.css`/`miku.css` 等为 `$OJ_CSS` 动态皮肤，保留。
4. **路由迁移**：删除 46 个根目录转发壳；URL 映射见 `docs/web-php-files.md`。特殊修正：`api/submit.php` 的 `strstr(REQUEST_URI)` 拼接、`api/register.php` 激活邮件 `dirname(REQUEST_URI)` 拼接改绝对路径；`include/problem.php` 新题链接指 `/admin/problem/problem.php`；`index.php` 重定向指 `/`；缓存文件路径（cache_start/submit）改 `OJ_ROOT` 基准；`api/vcode.php` 字体路径改 `OJ_ROOT`。
5. **admin/ 前台链接**：`../loginpage.php`、`../status.php`、`../online.php`、`../../problem.php` 等改 `/pages/...` 绝对路径；admin 内部相对引用（`../admin-header.php` 等）不变；`$admin_path_fix` 仅继续用于 theme/static 资源前缀。
