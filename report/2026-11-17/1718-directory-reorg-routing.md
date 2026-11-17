# 全目录整理落实：theme 重组 + 路由迁移 + 死文件清理

- 日期：2026-11-17 17:18
- 前置：1624 全目录扫描报告；用户批准"制定方案并落实，包括路由地址调整"，URL 策略选择"直接启用新 URL"，删除项经二次验证后用户确认"明确无用则全部删除"。

## 一、任务目标

将 admin 之外的混乱目录整理到位：theme/ 模板与资源归位、根目录转发壳移除并启用 pages/api 新 URL、SAE 遗留与死文件清理，同步文档。

## 二、所做改动

### 2.1 theme/ 模板按功能域分子目录（任务 1）

- 框架层留根：`header.php`、`footer.php`、`css.php`、`js.php`、`error.php`、`index.php`。
- 28 个页面模板 git mv 入 `problem/`（5）、`contest/`（7）、`submission/`（7）、`user/`（2）、`auth/`（5）、`misc/`（1）；23 个 pages 入口的 require 路径同步更新。
- `include/init.php` 增加 `set_include_path(OJ_ROOT ...)`，裸 `include("theme/...")` 不再依赖 cwd。
- 修复移动后深度敏感路径：`theme/problem/portal.php` 的 `dirname(__FILE__)`→`dirname(__DIR__)`；`theme/contest/conteststatistics.php` 的 bbcode require 改 `OJ_ROOT`。

### 2.2 theme/ 静态资源归位与死文件清理（任务 2）

- 移入 js/：`Chart.min.js`、`semantic.min.js`（原误放 css/）、根层 `bootstrap.min.js`、`clipboard.min.js`、`auto_refresh.js`。
- 移入 css/：`bootstrap.min.css`（字体 url 同步 `./fonts/`→`../fonts/`）、`bootstrap-theme.min.css`。
- 根层 `jquery.min.js` 与 js/ 版 md5 相同，删根层副本；admin-header/menu2 引用改指 js/。
- Google Fonts ttf 统一 fonts/（css/ 6 个同名副本 md5 相同删除；Exo/latin.css url 改 `../fonts/`）。
- 删除（零引用验证）：`theme/fonts/KaTeX_*`（21）、`theme/css/fonts/`（9）、`theme/mathjax.css`、`theme/css/latin-ext.css`、`theme/fonts/icons.ttf`（重复副本，semantic 用 css/ 版）。
- 保留：`white.css`/`kawai.css`/`miku.css` 等 `$OJ_CSS` 动态皮肤、`css/themes/default/`（semantic 内置）、`css/icons.*`（semantic url() 引用）。

### 2.3 路由迁移（任务 3，核心）

- 删除 46 个根目录转发壳（仅留 index.php）；旧 URL 现返回 404。
- URL 映射：pages/auth|problem|contest|submission|user|misc、api/ 见 docs/web-php-files.md。
- 迁移脚本重写 99 个文件：HTML href/action/src、PHP header(Location)、JS $.load/$.post/$.get/url:/xhr.open/this.src/attr、带查询串的 PHP/JS 字符串；`../` 前缀的 admin 前台链接一并绝对化。
- `$path_fix` 机制移除（header/css.php/js.php/footer/menu2）；资源前缀统一 `$OJ_CDN_URL."/theme"` 或 `$OJ_CDN_URL ?: '/'`。
- `theme/header.php` 增加 `<base href="/">`：兜底数据库题面/公告内容中的相对 `upload/`、`image/` 路径（已验证全站仅 comparesource 2 处 `href="#"` 且均有 preventDefault，base 无副作用）。
- 引导链：pages/api 首个 require 改 `__DIR__`，其余 `OJ_ROOT`；`./include/`、裸 `include/`、`./lang/` 全部转换。
- 特殊修正：`api/submit.php` strstr(REQUEST_URI) 拼接与缓存文件路径、`api/register.php` 激活邮件 dirname(REQUEST_URI) 拼接、`include/problem.php` 新题链接→`/admin/problem/problem.php`、`api/lip.php` 回调路径、index/logout/register/saasinit 重定向→`/`、`api/vcode.php` 字体路径→OJ_ROOT、`include/cache_start.php` 缓存路径→OJ_ROOT。
- include/ 二轮修复（首轮遗漏）：`login-hustoj/discuz/ldap/moodle.php`、`const.inc.php`、`setlang.php`、`profile.php`（含其输出的旧 URL）、`iplocation.php` QQWry.Dat 默认路径、`contest-check.php` curl require；`api/refresh-privilege.php` JS 跳转、`theme/auth/modifypage.php` set_post_key require。
- `api/session.php` 首个 require 误用 OJ_ROOT（未定义）→改 `__DIR__`（浏览器回归发现）。

### 2.4 死文件删除（任务 4，用户二次确认）

- SAE 遗留：`sae_app_wizard.xml`、`config.yaml`、`test.lst`、`service.html`。
- `bootstrap/js/`（BS3 JS+npm.js 零引用）；`bootstrap/img/` 保留（BS2 CSS url() 引用）、`bootstrap/css/` 保留（hoj.css/dark.css @import）。
- `theme/contest/contestrank-team.php`（零引用且 nav.php 缺失）。
- `src/core/judge_client/getindocker.sh`（Docker 测试脚本，范围外）；`loggedcalls.sh` 保留。

### 2.5 文档（任务 6）

- `docs/web-php-files.md` 重写为新 URL 结构。
- `docs/web-directory-reorganization.md` 头部更新 URL 策略决定 + 追加"六、执行结果"。
- `docs/frontend-deps.md` 资产路径同步 + 本轮删除清单补注。

## 三、验证方式与结果

1. **php -l**：pages/api/theme/include/admin/index.php 全量通过。
2. **引用审计脚本**：迁移后全仓库 URL 上下文零残留旧文件名；`$path_fix` 零残留；cwd 依赖零残留（index.php 根入口除外）。
3. **实例同步**：pkexec rsync --delete（用户确认，排除 db_info.inc.php/upload/admin/msg/cache）+ 三轮修复增量同步。
4. **冒烟脚本** `/tmp/ojtest/route-smoke.sh`：**40/40 通过**（21 页面特征 + 18 资源大小 + 旧 URL 404）。
5. **浏览器回归**（browser-use）：
   - 首页：新菜单 URL、logo、base、jQuery ✓
   - 题目 1001：按钮新 URL、SyntaxHighlighter、MathJax ✓
   - 提交页：ACE 编辑器 ✓；提交 AC 代码→/api/submit.php→状态页重定向→判题 **Accept**（solution 1004）✓
   - 源码查看：高亮渲染 ✓；单题统计：Chart.js canvas ✓；用户信息：ECharts canvas + 题目链接 ✓
   - 比赛 1000：榜单/统计页 ✓；公告 1004：marked+DOMPurify ✓
   - 后台：problem_list/news_list BS 新路径 + CSRF 加载 ✓
   - 登录/退出：admin 退出→testuser 登录成功（session 验证）✓；modifypage postkey ✓
6. **回归中发现并修复的 3 个 bug**：conteststatistics/portal 深度敏感路径、session.php OJ_ROOT 先用后定义、include/login-* 的 ./include cwd 依赖（均修复后复验通过）。

## 四、遗留问题与后续建议

- **既有问题（非本轮引入）**：`theme/user/userinfo.php` `$MSG_NUM` 未定义警告（lang 缺键，HEAD 即有）；普通用户登录成功 `history.go(-2)` 在空历史栈下跳 chrome-error（既有 UX）；submitpage 注释掉 footer 故无 js.php CSRF 注入（实例 $OJ_CSRF 未启用，提交正常；若启用需补 csrf 机制）。
- markdown-it/marked 双引擎收敛、admin BS2→BS3 迁移、compat 遗留清理仍为可选项。
- 外部书签/旧链接将 404（用户已确认不做兼容）；如有外部系统引用旧 URL 需自行更新。
- 冒烟脚本留存 /tmp/ojtest/route-smoke.sh 可供后续回归。