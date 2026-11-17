# 修复只读扫描发现的 5 个高危 bug

日期：2026-11-17

## 任务目标

修复此前只读代码扫描中确认的 5 个高危缺陷（用户导入越权、部署配置缺失、卸载脚本中断、随机密码生成失败、判题核心路径防护失效）。

## 所做改动

### 1. 用户导入越权与密码覆盖（高）

文件：`src/web/admin/user_import.php`

- 权限检查由 `problem_importer` 改为 `user_adder`（与 `user_add.php`、`menu2.php` 一致），题目导入员不再能导入用户。
- 删除 `ON DUPLICATE KEY UPDATE`（会重置已存在用户——含管理员——的密码）；改为先查询用户是否存在，已存在则跳过并提示，仅插入新用户。
- 上传分支补上 `require_once("../include/check_post_key.php")` CSRF 校验（表单本就生成 postkey，此前未校验）。
- 导入结果回显的 `user_id`/`expiry_date` 增加 `htmlentities` 转义。

### 2. 全新部署缺少 db_info.inc.php（高）

文件：`deploy.sh`、`install.sh`、`docs/deployment.md`

- 仓库只携带 `db_info.inc.php.example`，而 `deploy.sh` 完整性检查要求 `db_info.inc.php`，全新部署必然失败。检查项改为 `.example`。
- `install.sh` 的 `configure_web_config()` 开头增加：目标配置不存在时从 `.example` 复制生成，再执行原有 sed 写入。
- `docs/deployment.md` 部署前检查清单同步改为 `.example`，并说明配置由安装脚本生成。

### 3. 卸载脚本 set -e 中断（高）

文件：`uninstall.sh`、`uninstall-full.sh`

- `uninstall.sh` 中 4 处 `[[ … ]] || return`（drop_database / drop_database_user / purge_files / remove_judge_user）改为 `|| return 0`；原写法在条件为假时携带状态 1，`set -e` 下直接终止脚本，默认卸载在 drop_database 处中断。
- `confirm_uninstall` 中 4 处 `[[ … ]] && printf` 改为 if 语句，`|| return` 补 0。
- `uninstall-full.sh` `remove_created_database()` 末尾两处 `[[ … ]] && mysql` 改为 if 语句（DATABASE_CREATED=1 且 DB_USER_CREATED=0 时函数返回 1 导致后续清理被跳过）。

### 4. install.sh 随机密码生成 SIGPIPE（高）

文件：`install.sh`

- `random_alnum()` 原为 `tr -dc … </dev/urandom | head -c N`，`set -euo pipefail` 下 head 提前退出使 tr 收到 SIGPIPE，脚本 exit 141。
- 改为 `head -c 512 /dev/urandom | tr -dc 'A-Za-z0-9' | cut -c "1-N"`：有限读取、全管道消费完输入，无 SIGPIPE。512 字节过滤后约 380 个字母数字，远超最大需求 30。

### 5. judge_client 路径防护字符串字面量笔误（高）

文件：`src/core/judge_client/judge_client.cc`（约 2154 行）

- `if(!strstr("noip_file_name","//"))` 中变量误写为字符串字面量，检查恒真。改为 `strstr(noip_file_name,"//")`，恢复 NOIP 输出文件名路径防护的本意。

## 验证方式与结果

- `php -l src/web/admin/user_import.php`：无语法错误。
- `bash -n` 检查 deploy.sh / install.sh / uninstall.sh / uninstall-full.sh：全部通过。
- 在 `set -euo pipefail` 子 shell 中实测：
  - 新 `random_alnum` 输出长度 30/20/24 均正确，脚本不中断；
  - `[[ … ]] || return 0` 模式条件为假时脚本继续执行；
  - `remove_created_database` 的 if 模式在 DATABASE_CREATED=1、DB_USER_CREATED=0 时正常返回。
- `src/core/judge_client/` 下 `make` 编译通过（g++ + libmariadb），随后 `make clean` 并删除残留 .o，源码树恢复干净。
- 未运行 deploy.sh / install.sh / uninstall.sh 本体（系统级操作，需用户明确确认）。

## 遗留问题与后续建议

- 扫描发现的中/低危 bug 未在本次范围内，建议后续处理，优先级较高的有：
  - `api/login.php` 登录失败也记 'login ok' 且无 'login fail' 写入，防爆破锁定失效；
  - `include/check_get_key.php` 双 null 比较放行导致删除类操作可 CSRF；`admin/ajax.php` 全部写操作无 postkey 校验；
  - `admin/rejudge.php` SQL `where result=1,pass_rate=0` 应为 `and`；
  - `include/init.php` 无条件信任 X-Forwarded-For；
  - `contestrank.php` 未提交用户循环 off-by-one、`status.php` `$OJ_SIM & $showsim > 0` 优先级笔误、`api/submit.php` UPDATE 传错变量；
  - 判题核心多处 NULL 未检查（fopen / mysql_fetch_row）与文件名 escape 后缓冲区溢出隐患。
- `user_import.php` 行为变化：重复导入不再更新已有用户资料/密码，仅新增用户；如需批量更新已有用户，应另行设计带管理员确认的流程。
- 用户导入的功能正确性需在部署实例上手工验证（上传 CSV 走通新增/跳过两条路径）。