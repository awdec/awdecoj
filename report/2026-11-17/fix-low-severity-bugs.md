# 修复只读扫描发现的低危 bug

日期：2026-11-17（同日第三份报告；高危见 fix-high-severity-bugs.md，中危见 fix-medium-severity-bugs.md）

## 任务目标

修复只读扫描遗留的低危缺陷，覆盖后台、前台、判题核心与脚本四类。

## 所做改动

### 后台

- `src/web/admin/privilege_delete.php`：`window.setTimeOut(1000,"history.go(-1)")` 改为 `window.setTimeout("history.go(-1);",1000)`（函数名大小写+参数顺序）；删除结果回显的 `user_id`/`rightstr` 增加 htmlentities 转义（反射 XSS）。
- `src/web/admin/user_import.php`：初始化 `$max_length=20`（原未定义即比较）；zip 分支补 `$path=""`（原未定义）；GBK 表头分支 `$data[6]` 补 isset 保护。
- `src/web/admin/problem_add.php`：time_limit/memory_limit 补数值与范围校验（0.001–300 秒、1–2048 MB 整数），与 problem_edit.php 一致，非法输入直接拒绝。
- `src/web/admin/admin-header.php`、`src/web/api/login.php`：OJ_LOG_ENABLED 日志脱敏，password/passwd/postkey/getkey/csrf 字段以 `******` 替代后再 json 写入（原把含明文密码的整个 $_REQUEST 入日志）。

### 前台

- `src/web/pages/contest/contest.php`：比赛管理员豁免判断 session 键 `$OJ_NAME.'m'.$cid` 补下划线为 `'_m'`（与 contest-check.php、login.php 的权限转存一致），原写法永假。
- `src/web/pages/submission/ceinfo.php`、`reinfo.php`：悬空 `if (contest_locked(...,256))` 恢复本意——比赛设置 256 锁定位期间，非管理员/源码浏览者禁止查看编译/运行错误信息（错误页+exit）；管理员与 source_browser 豁免。
- `src/web/pages/submission/showsource.php`：考试锁定错误消息误显示 `$result[0][0]`（此时是 contest 行），改为 `$lockid`。
- `src/web/pages/submission/status.php`：比赛内按题号过滤时 `array_search` 返回 false 未处理（`$PID[false]` 取首元素、SQL 拼成 `num=''`），改为 false 时不加过滤条件。
- `src/web/pages/user/userinfo.php`：删除全文件无定义的 `$pids` 死代码分支。
- `src/web/include/contest-check.php`：个人限时赛首次访问记录 IP 的分支同样无条件采信 X-Forwarded-For/X-Real-IP（中危修复时遗漏的同类点），改为只取 REMOTE_ADDR。

### 判题核心与 SQL

- `src/core/judge_client/judge_client.cc`：
  - `get_sim()` 入口初始化 `sim_s_id=0`（原 sim 文件缺失/读取失败时未初始化参与 `solution_id<=sim_s_id` 比较）；`if(2==fscanf(...));` 空语句笔误改为读取失败时重置 sim_s_id。
  - cookie 软链条件写反：`if(!system("ln -s ...")) printf("cookie link fail")` 成功时报失败，去掉 `!`。
  - count_in_files 双分号清理。
- `src/core/judged/judged.cc`：turbo_mode2 中 `if (mysql_real_query(...));` 空语句笔误，改为直接执行。
- `src/install/db.sql`：`loginlog` 补 `IF NOT EXISTS`（14 张表中唯一缺失，重复导入报错）。

### 脚本

- `src/core/sim/sim.sh`：`` for i in `ls ../data/$2/ac/*.$EXTENSION` `` 改为直接 glob 遍历并给路径/参数加引号，消除含空格路径的词分裂。
- `src/core/make.sh`：`apt-get install similarity-tester` 补 `-y` 与 DEBIAN_FRONTEND=noninteractive（原非交互环境必失败走源码编译分支）。
- `uninstall.sh`：帮助文案"删除 judge 系统用户及其主目录"与实际 `userdel`（无 -r，保留主目录）不符，改文案为"保留其主目录"。选择改文案而非加 -r，保持默认卸载的可恢复性设计。

## 验证方式与结果

- 全部改动 PHP 文件 `php -l` 通过（12 个文件）。
- `bash -n` 检查 sim.sh / make.sh / uninstall.sh 通过。
- judge_client 与 judged 重新 `make` 编译通过，0 error / 0 warning，产物已清理。
- 疑点核实避免误改：`contest_locked`/`problem_locked` 的 SQL `c.contest_type & ? > 0` 看似与 status.php 同款优先级 bug，但 **MySQL 中 `&` 优先级高于 `>`**（与 PHP 相反），语义本就正确，未改动。
- `$MSG_WARNING_ACCESS_DENIED` 语言常量与 reinfo 的 setlang 引入已确认存在。

## 有意不修的项（说明）

- `include/my_func.inc.php` 弱密码哈希（md5+sha1 4 字符盐、兼容无盐旧 md5）：历史遗留，改动会使存量用户无法登录，需配合迁移方案单独立项。
- `src/install/judge.conf` 默认 root/root：install.sh 部署时会 sed 覆盖，仅手工部署有风险，保留示例值。

## 遗留问题与后续建议

- 需部署实例手工验证：权限删除页跳转、用户导入（含 GBK/zip 模板）、新增题目非法时限拒绝、比赛 256 锁定位下 ceinfo/reinfo 拦截、比赛管理员统计豁免、相似度检测（sim.sh 空格路径）、日志脱敏效果。
- ceinfo/reinfo 的 256 位拦截是按注释与锁机制语义恢复的行为，若现行比赛从未使用该位则无感知；如有特殊用法需确认。
- 弱哈希迁移建议：新增 password_hash/bcrypt 列或前缀标记，登录时透明重哈希，另行设计。
- 至此扫描发现的高/中/低危 bug 已全部处理（除上述两项有意保留）。