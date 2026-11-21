# 01 · 现状清单（路由 / 入口 / 接口 / 301 / 表单 / 深链）

> 冻结依据：2026-11-20 对仓库的只读调研 + dev 实例（`127.0.0.1:8080`，`OJ_NAME=MYOJ-DEV`）实测。
> 本文件只描述「现状」，不提出改动。所有路径均为 `src/web/` 下的相对路径，URL 为根绝对路径。

---

## 1. 入口与路由现状

### 1.1 根目录唯一入口

2026-11-17 路由重组后，根目录**只保留一个 PHP 入口** `index.php`（`theme/index.php` 为模板）。其余页面全部在 `/pages/...`，接口全部在 `/api/...`。浏览器 URL 即实现文件路径，不再有转发壳。

| URL | 入口 | 模板 | 缓存 | 特殊行为 |
|---|---|---|---|---|
| `/` | `index.php` | `theme/index.php` | `$cache_time=30`, `$OJ_CACHE_SHARE=false` | 若设置 `$OJ_ON_SITE_CONTEST_ID` → 302 到 `/pages/contest/contest.php?cid=`；`$OJ_LONG_LOGIN` 时注入 `GET /api/login.php` 并在 800ms 后 reload |

入口引导链：`include/db_info.inc.php` → `init.php`（定义 `OJ_ROOT`、设置 `include_path`、安全响应头、`session_set_cookie_params(lifetime=0, httponly, SameSite=Strict)`、`session_start()`）→ `pdo.php` / `memcache.php`。pages/api 首个 `require` 用 `__DIR__`，其余用 `OJ_ROOT`。

### 1.2 `pages/` 页面入口 → `theme/` 模板（33 个入口）

| 主 URL | 页面入口 | 模板 |
|---|---|---|
| `/` | `index.php` | `theme/index.php` |
| `/pages/problem/problemset.php` | `pages/problem/problemset.php` | `theme/problem/problemset.php` |
| `/pages/problem/problem.php` | `pages/problem/problem.php` | `theme/problem/problem.php` |
| `/pages/problem/problemstatus.php` | `pages/problem/problemstatus.php` | `theme/problem/problemstatus.php` |
| `/pages/problem/category.php` | `pages/problem/category.php` | `theme/problem/category.php` |
| `/pages/problem/portal.php` | `pages/problem/portal.php` | `theme/problem/portal.php`（**见 §7 待复核**） |
| `/pages/submission/submitpage.php` | `pages/submission/submitpage.php` | `theme/submission/submitpage.php` |
| `/pages/submission/status.php` | `pages/submission/status.php` | `theme/submission/status.php`（无 cid）/ `theme/contest/conteststatus.php`（有 cid） |
| `/pages/submission/showsource.php` | 同名 | `theme/submission/showsource.php` |
| `/pages/submission/showsource2.php` | 同名 | `theme/submission/showsource2.php` |
| `/pages/submission/getsource.php` | 同名 | 无模板，直接输出源码 |
| `/pages/submission/comparesource.php` | 同名 | `theme/submission/comparesource.php` |
| `/pages/submission/ceinfo.php` | 同名 | `theme/submission/ceinfo.php` |
| `/pages/submission/reinfo.php` | 同名 | `theme/submission/reinfo.php` |
| `/pages/contest/contest.php` | 同名 | `theme/contest/contest.php`（`?cid=`）/ `theme/contest/contestset.php`（列表） |
| `/pages/contest/contestrank.php` | 同名 | `theme/contest/contestrank.php` |
| `/pages/contest/contestrank-oi.php` | 同名 | `theme/contest/contestrank-oi.php` |
| `/pages/contest/contestrank.xls.php` | 同名 | 无模板，直接导出 xls |
| `/pages/contest/conteststatistics.php` | 同名 | `theme/contest/conteststatistics.php` |
| `/pages/contest/recent-contest.php` | 同名 | `theme/contest/recent-contest.php` |
| `/pages/auth/loginpage.php` | 同名 | `theme/auth/loginpage.php` |
| `/pages/auth/registerpage.php` | 同名 | `theme/auth/registerpage.php` |
| `/pages/auth/modifypage.php` | 同名 | `theme/auth/modifypage.php` |
| `/pages/auth/lostpassword.php` | 同名 | `theme/auth/lostpassword.php` / `lostpassword2.php` |
| `/pages/auth/lostpassword2.php` | 同名 | 无独立模板 |
| `/pages/auth/active.php` | 同名 | 无模板 |
| `/pages/auth/batch_register.php` | 同名 | 内联 `theme/header.php` + `theme/footer.php` |
| `/pages/user/userinfo.php` | 同名 | `theme/user/userinfo.php` |
| `/pages/user/online.php` | 同名 | `theme/user/online.php` |
| `/pages/misc/news.php` | 同名 | `theme/misc/news.php` |
| `/pages/misc/viewnews.php` | 同名 | `theme/misc/viewnews.php` |
| `/pages/misc/fancy.php` | 同名 | 纯静态 HTML（AC 动画 iframe） |

框架层模板（无直接 URL）：`theme/header.php`、`footer.php`、`css.php`、`js.php`、`error.php`、`pagination.php`。

### 1.3 主要 URL 的 query 参数形态

| URL | query 参数 |
|---|---|
| `/pages/problem/problemset.php` | `?id=`（题号跳题）、`?page=`、`?search=`、`?title=`、`?algorithm=`、`?source=`、`?resource=`、`?ajax` |
| `/pages/problem/problem.php` | `?id=1000`、`?cid=&pid=`（比赛题）、`?spa` |
| `/pages/problem/problemstatus.php` | `?id=`、`?page=` |
| `/pages/submission/submitpage.php` | `?id=`、`?cid=&pid=`、`?sid=`、`?spa`、`?langmask` |
| `/pages/submission/status.php` | `?cid=`、`?top=`、`?user_id=`、`?problem_id=`、`?language=`、`?jresult=`、`?showsim=`、`?school=`、`?group_name=`、`?page=`、`?fixed=`、`?spa` |
| `/pages/submission/{showsource,showsource2,getsource}.php` | `?id=`（solution_id） |
| `/pages/submission/{ceinfo,reinfo}.php` | `?sid=` |
| `/pages/submission/comparesource.php` | `?left=`、`?right=` |
| `/pages/contest/contest.php` | `?cid=`、`?my`、`?keyword=`、`?page=` |
| `/pages/contest/contestrank.php` | `?cid=`（必填）、`?down`、`?user_id=`（高亮） |
| `/pages/contest/contestrank-oi.php` | `?cid=`、`?down`、`?spa` |
| `/pages/user/userinfo.php` | `?user=` |
| `/pages/user/online.php` | `?search=` |
| `/pages/misc/news.php` / `viewnews.php` | `?page=` / `?id=` |
| `/pages/auth/active.php` | `?code=` |

> **`?spa` 不是 SPA**：它只是 `theme/header.php:54` 的「省略页面壳输出」开关（不输出 `<body>`/遮罩/导航/`#main`），用于 iframe 嵌入与导出；`api/submit.php` 会把该标志透传到状态页 URL。不得当作已有前端路由能力。

### 1.4 `api/` 端点（15 个）

| 端点 | 用途 |
|---|---|
| `/api/login.php` | 登录（含登录模块 `login-<$OJ_LOGIN_MOD>.php`、失败限流、SESSION 权限写入） |
| `/api/logout.php` | 退出，清 `$OJ_NAME` 命名空间 SESSION/cookie，`session_destroy()` |
| `/api/register.php` | 注册（`$OJ_REGISTER`、邮件激活链接 `/pages/auth/active.php?code=`） |
| `/api/modify.php` | 修改资料/密码 |
| `/api/vcode.php` | GIF 验证码 |
| `/api/session.php` | **会话保活**：隐藏 iframe 宿主，内层 300 秒自刷新，检查 `users.defunct='Y'` 后销毁会话 |
| `/api/csrf.php` | 返回 hidden input **HTML 片段**（非 JSON），token 一次性，会话最多 10 个 |
| `/api/status-ajax.php` | 提交状态轮询（见 02/03） |
| `/api/problem-ajax.php` | `?pid=` 返回出题人链接 HTML |
| `/api/submit.php` | 代码提交（CSRF 可选、验证码、语言掩码、比赛权限、冷却、缓存失效、跳转状态页） |
| `/api/service.php` | **固定 404**（前 4 行 `header 404; echo "接口未启用"; exit;`，其后 210 行不可达），不复用 |
| `/api/refresh-privilege.php` | 重读 privilege 表刷新 SESSION 权限 |
| `/api/setlang.php` | `?lang=cn|en` 写 SESSION + cookie 后 `history.go(-1)` |
| `/api/saasinit.php` | SaaS 子域初始化 |
| `/api/lip.php` | 内网 IP 探测 |

---

## 2. 旧根路径 301 清单（47 条，逐条冻结）

来源：`docs/migration/legacy-redirects.conf`。统一写法：

```nginx
location = /旧路径.php { return 301 /新/路径.php$is_args$args; }
```

`$is_args$args` 连用表示**查询串原样透传**（`?id=1000`、`?cid=8795`、`?user=xxx` 均保留）。**47 条无一例外**都带该后缀。该文件由迁移步骤在 nginx `server` 块内 `include` 加载。

### 2.1 前台 28 条（conf 第 6–33 行）

| # | 旧根路径 | 301 目标 |
|---|---|---|
| 1 | `/status.php` | `/pages/submission/status.php` |
| 2 | `/problem.php` | `/pages/problem/problem.php` |
| 3 | `/problemset.php` | `/pages/problem/problemset.php` |
| 4 | `/problemstatus.php` | `/pages/problem/problemstatus.php` |
| 5 | `/contest.php` | `/pages/contest/contest.php` |
| 6 | `/contestrank.php` | `/pages/contest/contestrank.php` |
| 7 | `/conteststatistics.php` | `/pages/contest/conteststatistics.php` |
| 8 | `/conteststatus.php` | `/pages/submission/status.php` |
| 9 | `/submitpage.php` | `/pages/submission/submitpage.php` |
| 10 | `/showsource.php` | `/pages/submission/showsource.php` |
| 11 | `/showsource2.php` | `/pages/submission/showsource2.php` |
| 12 | `/reinfo.php` | `/pages/submission/reinfo.php` |
| 13 | `/ceinfo.php` | `/pages/submission/ceinfo.php` |
| 14 | `/comparesource.php` | `/pages/submission/comparesource.php` |
| 15 | `/getsource.php` | `/pages/submission/getsource.php` |
| 16 | `/login.php` | `/pages/auth/loginpage.php` |
| 17 | `/register.php` | `/pages/auth/registerpage.php` |
| 18 | `/modifypage.php` | `/pages/auth/modifypage.php` |
| 19 | `/lostpassword.php` | `/pages/auth/lostpassword.php` |
| 20 | `/lostpassword2.php` | `/pages/auth/lostpassword2.php` |
| 21 | `/active.php` | `/pages/auth/active.php` |
| 22 | `/userinfo.php` | `/pages/user/userinfo.php` |
| 23 | `/online.php` | `/pages/user/online.php` |
| 24 | `/news.php` | `/pages/misc/news.php` |
| 25 | `/viewnews.php` | `/pages/misc/viewnews.php` |
| 26 | `/fancy.php` | `/pages/misc/fancy.php` |
| 27 | `/session.php` | `/api/session.php` |
| 28 | `/csrf.php` | `/api/csrf.php` |

### 2.2 后台及特殊 19 条（conf 第 35–53 行）

| # | 旧路径 | 301 目标 |
|---|---|---|
| 29 | `/admin/contest_list.php` | `/admin/contest/contest_list.php` |
| 30 | `/admin/contest_add.php` | `/admin/contest/contest_add.php` |
| 31 | `/admin/contest_edit.php` | `/admin/contest/contest_edit.php` |
| 32 | `/admin/problem_list.php` | `/admin/problem/problem_list.php` |
| 33 | `/admin/problem_add.php` | `/admin/problem/problem_add.php` |
| 34 | `/admin/problem_edit.php` | `/admin/problem/problem_edit.php` |
| 35 | `/admin/problem_data.php` | `/admin/problem/problem_data.php` |
| 36 | `/admin/problem_import.php` | `/admin/problem/problem_import.php` |
| 37 | `/admin/problem_export.php` | `/admin/problem/problem_export.php` |
| 38 | `/admin/rejudge.php` | `/admin/problem/rejudge.php` |
| 39 | `/admin/user_list.php` | `/admin/user/user_list.php` |
| 40 | `/admin/user_add.php` | `/admin/user/user_add.php` |
| 41 | `/admin/changepass.php` | `/admin/user/changepass.php` |
| 42 | `/admin/privilege_list.php` | `/admin/user/privilege_list.php` |
| 43 | `/admin/privilege_add.php` | `/admin/user/privilege_add.php` |
| 44 | `/admin/news_list.php` | `/admin/news/news_list.php` |
| 45 | `/admin/news_add.php` | `/admin/news/news_add.php` |
| 46 | `/admin/news_edit.php` | `/admin/news/news_edit.php` |
| 47 | `/admin/watch.php` | `/pages/contest/contest.php`（功能已移除，就近映射，同样带 `$is_args$args`） |

### 2.3 核对结论与运行时状态

- **清单级核对**：47 条连续无缺号；`scripts/check-redirects.sh` 解析出 47 条（与文件行数一致），每条目标均带 `$is_args$args`；查询串透传用例为 `?w0=probe123` ⇒ 期望 `Location` 含 `<目标>?w0=probe123`。
- **运行时状态（2026-11-20 实测）**：dev 实例 `127.0.0.1:8080` 对 47 条旧路径**全部返回 404**，即**未加载 301 兼容层**。归档见 `baseline-data/2026-11-20-redirects.txt`。这不代表规则有误，但意味着 B0 只能冻结清单，运行时验证必须在加载了 conf 的环境补做（B3/B11 前完成）。
- 301 为 3xx，浏览器对非 GET/HEAD 通常转为 GET，**POST body 不保留**；表单与 API 不得依赖 301。
- 与 `docs/web-directory-reorganization.md:337` 的早期「不用 301」表述属不同阶段产物，以本 conf 为现行兼容层。

---

## 3. 表单目标清单

| 功能 | 模板 | action / 方法 | 关键字段 |
|---|---|---|---|
| 登录 | `theme/auth/loginpage.php` | `POST /api/login.php` | `user_id`、`password`（前端 hex_md5）、`vcode` |
| 注册 | `theme/auth/registerpage.php` | `POST /api/register.php` | `user_id/email/employee_num/nick/password/rptpassword/vcode` |
| 提交代码 | `theme/submission/submitpage.php` | `POST /api/submit.php`（`?spa` 时 `$.post("/api/submit.php?ajax")`），`enctype=multipart/form-data` | `cid`/`pid`、`language`、`source`、`input_text`、`vcode`、`encoded_submit`、文件 `answer` |
| 修改资料 | `theme/auth/modifypage.php` | `POST /api/modify.php` | `nick/employee_num/opassword/npassword/rptpassword/email/vcode` |
| SaaS 初始化 | `theme/auth/modifypage.php` | `POST /api/saasinit.php` | `friendly` |
| 找回密码 | `theme/auth/lostpassword.php` / `lostpassword2.php` | `POST` 页面自提交 | — |
| 题号跳题 | `theme/problem/problemset.php` | `GET /pages/problem/problem.php` | `id` |
| 题目筛选 | `theme/problem/problemset.php` | `GET` 自提交（`action=""`） | `title/algorithm/source`（另 `resource/search` 由入口处理） |
| 比赛搜索 | `theme/contest/contestset.php` | `GET /pages/contest/contest.php` | `keyword`、隐藏 `my=1` |
| 状态筛选 | `theme/submission/status.php` / `theme/contest/conteststatus.php` | `GET /pages/submission/status.php` | `problem_id/user_id/school/group_name/language/jresult` |
| 在线用户搜索 | `theme/user/online.php` | `GET` 自提交 | `search` |
| 比赛密码 | 由 `include/contest-check.php` 拼入错误页 | `POST /pages/contest/contest.php?cid=` | `password` |
| 比赛统计密码 | `theme/contest/conteststatistics.php` 内联处理 | `POST`（无 form 标签） | `password` |

**全局 CSRF 注入**：`theme/js.php` 在 `$(document).ready` 内对所有 `<form>` 追加 `<div id='csrf'/>` 并 `load("/api/csrf.php")`。因选择器用 `#csrf` 而非 class，多表单页面会产生重复 id；后台 `admin/admin-header.php` 有同构实现。**重构时不得静默移除**。

---

## 4. 深链与锚点

| 类型 | 位置 | 说明 |
|---|---|---|
| `<base href="/">` | `theme/header.php:34` | 兜底题面/公告正文中的相对 `upload/`、`image/` 路径。**新资源一律用根绝对路径**（D4） |
| 排名用户锚点 | `theme/contest/contestrank.php:68` 定义 `<a name="$user_id">`；`theme/user/userinfo.php:85` 生成 `?cid=<id>#<user_id>` | 跨页定位高亮；另有 `?user_id=` → `bgcolor=#ffff77` 高亮分支 |
| `#MyOJ` | `theme/auth/modifypage.php:51`；`api/register.php:222` 跳转 `/pages/auth/modifypage.php#MyOJ` | SaaS 分支锚点 |
| `#save-lhs` / `#save-rhs` | `theme/submission/comparesource.php` | JS 拦截的占位链接 |
| `#csrf` | `theme/js.php:31` | JS 选择器型注入点，非导航深链 |
| 提交后跳转 | `api/submit.php:483-491` | `?user_id=...&spa&cid=$cid&top=$insert_id&fixed=` |
| 邮件激活 | `api/register.php:190` | 绝对地址 `/pages/auth/active.php?code=` |

---

## 5. 公共壳与全局约定（前后台耦合点，D7）

| 文件 | 关键内容 |
|---|---|
| `theme/header.php` | `<base href="/">`；全站 jQuery `/vendor/jquery/jquery-latest.js`；`?spa` 包裹整个 body/导航/`#main`；`#oj-nav-loading` 遮罩；Semantic UI 固定菜单；`$OJ_NEED_LOGIN` 跳转白名单 |
| `theme/footer.php` | 全站 `theme/js/semantic.min.js`；`include js.php`；**隐藏 iframe `#sk` → `/api/session.php`**（20 分钟重设 src，内层 5 分钟自刷新）；版权与备案 |
| `theme/css.php` | 固定 6 个 CSS：`style.css`、`tomorrow.css`、`semantic.min.css?v=0.1`、`FiraMono.css`、`latin.css`、`Exo.css?v=0.1`；条件皮肤 `$OJ_CSS`（默认 `white.css`） |
| `theme/js.php` | 跑马灯读取 `admin/msg/$domain.txt`；**`#csrf` 注入**；`window.oj_postkey`；`$OJ_BG` 背景；非 rank 页表格 hover 绑定；`problem_add_source()` 内联表单；`.hint pre` 折叠 |

后台 `admin/admin-header.php`、`admin/menu2.php` 仍加载前台主题 CSS 与全局脚本并叠加 Bootstrap 2/3 —— 每次改公共壳都必须跑后台代表性页面视觉回归。

---

## 6. 页面级缓存参数（D3/D5 基线）

`include/cache_start.php` 生成共享 HTML 缓存键：

```
sid = md5( $OJ_NAME + HTTP_HOST [+ session_id + IP + user_id ] + REQUEST_URI )
cache_file = OJ_ROOT/cache/cache_<sid>.html
```

- 仅当 `$OJ_CACHE_SHARE` 为假且已登录时追加会话/IP/user_id；管理员强制不共享。
- 缓存键**采信 `HTTP_X_FORWARDED_FOR`**，与 `docs/deployment.md`「只取 `REMOTE_ADDR`」口径不一致（见 09 §5）。
- `cache_end.php` 的文件写入分支被注释，无 APCu/Memcache 时不落盘（dev 实测 `src/web/cache/` 文件数 = 0，但响应出现 `<!-- cached -->`，说明 dev 走 APCu/Memcache 分支）。
- 命中标记 `<!-- cached -->` / `<!--not cached-->`，是基线采集中 3 字节波动的来源。

| 页面 | `$cache_time` | `$OJ_CACHE_SHARE` |
|---|---|---|
| `/` | 30 | false |
| `pages/submission/status.php` | 2 | false |
| `pages/contest/contest.php` | 1（有 cid）/ 10 | false |
| `pages/contest/contestrank.php` | 10 | **true** |
| `pages/contest/contestrank-oi.php` | 10 | false |
| `pages/problem/problemset.php` / `problem.php` | 10 | false |
| `pages/problem/problemstatus.php` | 30 | false |
| `pages/misc/news.php` / `contest/recent-contest.php` | 30 | **true** |
| `pages/submission/{showsource2,getsource,comparesource}.php` | 90 | false |
| `pages/auth/loginpage.php` | 1 | — |
| `pages/user/userinfo.php` | `cache_end.php` 引入被注释 | — |

---

## 7. 待复核项（B0 记录，不在本批修改）

1. `pages/problem/portal.php:145` 使用 `require("theme/" . basename(__FILE__))`（字面 `theme/portal.php`），而实际模板在 `theme/problem/portal.php`。需确认该分支是否可达、是否依赖 `include_path` 或已被路由重组废弃。
2. dev 实例未加载 301 兼容层 → B3 前补 include。
3. dev 实例无题目/提交数据 → 建题 + 传数据后重采真实数据规模基线。
4. `api/modify.php` 中 `check_post_key.php` 引用被注释，属 B8 独立安全评审项，不在本批静默启用。
