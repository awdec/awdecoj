# 修复只读扫描发现的中危 bug

日期：2026-11-17（同日第二份报告，高危修复见 fix-high-severity-bugs.md）

## 任务目标

修复只读代码扫描中确认的 8 项中危缺陷（登录防爆破失效、getkey 绕过与 ajax CSRF、rejudge SQL 笔误、IP 伪造、排行榜 off-by-one、相似度条件优先级、提交写回传错变量、判题核心 NULL/溢出）。

## 所做改动

### 1. 登录日志与防爆破失效

文件：`src/web/api/login.php`

- 原末尾无条件 INSERT `'login ok'`（失败分支不 exit 也会执行，且 cookie 路径 `$user_id` 未定义）。
- 成功日志移入成功分支，user_id 改用 `$login`；失败分支（仅表单登录路径）INSERT `'login fail'`，使 `OJ_LOGIN_FAIL_LIMIT` 的 5 分钟失败计数锁定真正生效。
- cookie 登录路径补 `$C_res = ""` 初始化。

### 2. getkey 校验绕过与 ajax CSRF

文件：`src/web/include/check_get_key.php`、`src/web/admin/ajax.php`、`src/web/admin/user_list.php`、`src/web/admin/news_list.php`、`src/web/admin/contest_add.php`、`src/web/template/syzoj/problem.php`、`src/web/template/syzoj/js.php`

- `check_get_key.php`：原 `$_SESSION[getkey] != $_GET[getkey]` 在两者都缺失时 `null != null` 为 false 直接放行。改为与 `check_post_key.php` 一致的三重判断（session 存在、GET 存在、相等），影响 problem_del / privilege_delete / user_df_change / news_df_change 等删除类操作。
- `admin/ajax.php`：POST 入口增加 postkey 校验；因 ajax 会被页面内多次调用，校验后**不消耗** key（区别于一次性 check_post_key），失败返回 403。
- 前端动态表单补 postkey：user_list.php（4 处双击编辑表单）、news_list.php（1 处）、模板 problem.php（db_click_modify）、js.php（problem_add_source）注入隐藏域；各页在脚本中输出 `oj_postkey` JS 变量（仅管理员/编辑等有权用户生成）；contest_add.php 的 `problem_get_title` 同步调用携带 postkey。

### 3. rejudge SQL 逗号笔误

文件：`src/web/admin/rejudge.php`

- `where result=1,pass_rate=0` 改为 `result=1 and pass_rate=0`。原写法在 OJ_REDIS 开启时查询失败、`foreach(-1)` 致命错误，重评队列失效。

### 4. X-Forwarded-For IP 伪造

文件：`src/web/include/init.php`、`docs/deployment.md`

- 删除对 `HTTP_CLIENT_IP` / `HTTP_X_FORWARDED_FOR` / `HTTP_X_REAL_IP` 的无条件采信，`$ip` 只取 `REMOTE_ADDR`（保留格式校验）。默认 Nginx 直连部署不受影响；反代部署需自行还原真实 IP（已写入 deployment.md 运维节）。

### 5. 排行榜 off-by-one（含同病的两个变体）

文件：`src/web/pages/contest/contestrank.php`、`contestrank-oi.php`、`contestrank.xls.php`

- 三个排名页的"未提交参赛用户"循环均先赋值 `$U[$user_cnt]` 后自增，而主循环先自增（1-based），导致覆盖榜单最后一人。统一改为先 `$user_cnt++` 再赋值。扫描只报了 ACM 版，检查发现 OI 版与 xls 导出同病，一并修复。

### 6. 相似度显示条件优先级

文件：`src/web/pages/submission/status.php`（181、220 两行）

- `$OJ_SIM & $showsim > 0` 中 `>` 优先于 `&`，实际计算 `$OJ_SIM & ($showsim>0)`。改为 `($OJ_SIM & $showsim) > 0`。

### 7. 提交写回传错变量

文件：`src/web/api/submit.php`

- `UPDATE solution SET result=?` 传入的 `$result` 是前文查询遗留数组（正常路径）；反机器人分支会有意置为 rand(5,11)。在反机器人分支前初始化 `$result = 0`，正常提交写回待判值 0，同时修正后续 `$result == 0` 的 Redis/UDP 触发判断。

### 8. 判题核心 NULL 检查与缓冲区溢出

文件：`src/core/judged/judged.cc`、`src/core/judge_client/judge_client.cc`

- `judged.cc` write_log：fopen 失败后原来继续 `fprintf(NULL)`，补 `return`。
- 两处 `MYSQL_OPT_CONNECT_TIMEOUT` 传 `const char*`（API 要求 `unsigned int*`，越界读栈、超时值为垃圾）：judged.cc init_mysql 与 judge_client.cc init_mysql_conn 均改为 `const unsigned int timeout = 30`。
- `_addceinfo_mysql` / `_addreinfo_mysql`：fopen ce.txt / error.out 失败时补 `return`，避免 fgets(NULL) 崩溃导致提交卡死。
- `_get_custominput_mysql`：`mysql_fetch_row(res)` 前检查 res；顺带 guarding data.in 的 fopen。
- `_get_solution_info_mysql` / `_get_problem_info_mysql`：提交/题目被删时 row 为 NULL 原会段错误，改为 write_log 记录后 exit(1)。
- prepare_files 溢出：调用方 `infile/outfile/userfile` 仅 `BUFFER_SIZE/10`（409B），而 escape 对单引号 4 倍膨胀后的文件名 sprintf 进来可栈溢出。三个缓冲区扩为 `BUFFER_SIZE*4`（目录项名最长 255B，escape 后 ≤1020B，加路径前缀远小于 16KB）。

## 验证方式与结果

- 全部改动 PHP 文件 `php -l` 通过（login、check_get_key、ajax、user_list、news_list、contest_add、模板 problem/js、rejudge、init、contestrank×3、status、submit）。
- `src/core/judge_client/` 与 `src/core/judged/` 下 `make` 均编译通过（g++ + libmariadb，-Wall 无新警告），产物已清理（judged makefile 无 clean 目标，手工删除二进制与 .o）。
- getkey 生成方（set_get_key.php 及各 list 页）确认合法链接流程不受影响。
- ajax postkey：确认 set_post_key 生成的是持久 session key，ajax 采用不消耗校验不会破坏页面内多次编辑；所有已知 ajax 调用点（user_list、news_list、contest_add、模板 problem、js.php）均已携带 postkey。
- 未运行部署实例，功能正确性需手工验证（见下）。

## 遗留问题与后续建议

- 需部署实例手工验证：登录失败锁定（连续错密码触发）、后台双击编辑（用户/公告/题目时限）、题目删除等 getkey 链接、比赛排行榜含未提交用户、重评（含 OJ_REDIS 场景）、判题全流程（编译错误/运行错误回写、题目被删时的受控退出）。
- 低危项未处理：privilege_delete.php 的 setTimeOut 笔误与反射 XSS、contest.php session 键缺下划线、ceinfo/reinfo 悬空 if、admin-header 明文密码入日志、problem_add 时限校验缺失、judge_client 其余笔误（3834 条件写反、sim_s_id 未初始化）、db.sql loginlog 缺 IF NOT EXISTS 等。
- `init.php` 中 `OJ_LIP_URL` 开启时仍允许 `lip` cookie 覆盖 IP，属配置开关控制的既有功能，未改动；如启用该功能需另行评估。
- 反代/CDN 部署现在需要额外配置还原 REMOTE_ADDR，已在 docs/deployment.md 说明。