# 安装/卸载脚本完整性审查

## 任务目标

检查 `deploy.sh`、`install.sh`、`uninstall.sh`、`uninstall-full.sh` 是否完整可用，核对脚本与仓库资源（db.sql、judge.conf、db_info 模板、判题核心、cron 脚本）的一致性。本次为只读审查 + 本地编译验证，未执行任何部署/卸载操作。

## 验证方式与结果

- `bash -n` 四个脚本全部通过（本机无 shellcheck）。
- `deploy.sh` 的 `check_project_files` 所需文件全部存在（含 `data/`、`template/bs3/jquery.min.js`、`template/syzoj/index.php`、`src/core/make.sh` 等）。
- `db.sql` 头部 `create database if not exists jol ;` / `use jol;` 与 install.sh 的 sed 替换模式匹配；`users`（group_name、activecode）、`solution`（pass_rate）、`privilege`、`news` 表结构与脚本 SQL 一致；`employee_num` 由 `apply_schema_fixes` 的 `ADD COLUMN IF NOT EXISTS` 补齐（MariaDB 支持）。
- `judge.conf` 示例包含 install.sh 全部 13 个 sed 目标键；`db_info.inc.php.example` 的 8 个 sed 模式全部匹配。
- 管理员密码哈希（md5 → sha1+4 位 salt → base64，恰 32 字符）与 Web 端 `my_func.inc.php` 的 `pwGen`/`pwCheck` 一致，且适配 `users.password varchar(32)`。
- 语言集合 `0-10,12-22` 与 `const.inc.php` 语言表一致，对应编译器（gnucobol、r-base、guile-3.0、mono-devel、gnustep、octave、gfortran、sqlite3、nodejs、golang-go、lua5.4、clang、fp-compiler 等）均在 apt 安装列表中；`ensure_commands` 补齐 gmcs/lua/luac/f95 链接。
- `judged` 的 daemon fork 行为与 pid 文件路径 `/home/judge/etc/judge.pid` 与 systemd 单元 `Type=forking`/`PIDFile` 匹配。
- 在本机（Ubuntu 22.04，g++ 11，libmariadb-dev）对 `src/core/judged/` 与 `src/core/judge_client/` 执行 `make`，均编译成功；验证后已清理新增构建产物。
- `uninstall-full.sh` 的清单键名、路径与 `install.sh` 写入的 `deployment.env`/包清单完全对应；`uninstall.sh` 从 judge.conf 探测库名/用户并有标识符校验与 `/home/judge` 目录白名单。

**结论：脚本主体完整、可用，主流程（全新 Ubuntu 22.04/24.04 一键部署 → 保守卸载/受管卸载）逻辑闭环。以下为发现的问题。**

## 发现的问题

### 较重要

1. **`--enable-docker` 选项永远无法生效**：`install.sh:550` 的 `maybe_enable_docker` 依赖 `src/install/Dockerfile`，仓库中不存在该文件；即使 Docker 安装成功也只会 warn 并退回本机判题。AGENTS.md 已明确 Docker 判题不在范围内，建议从 `deploy.sh`/`install.sh` 移除该选项或在帮助文本中注明。
2. **iptables 规则残留**：`judged.cc`（main 中）每次启动执行 `iptables -A OUTPUT -m owner --uid-owner judge -j DROP`，两个卸载脚本都不清理该规则，且规则随 judged 每次重启累积；`userdel judge` 后规则变为按数字 UID 匹配继续残留。
3. **输入校验缺口**：`install.sh` 的 `validate_inputs` 未校验 `DB_NAME`（deploy.sh 有校验，但直接以环境变量运行 install.sh 时缺失）；`ADMIN_EMAIL`、`ADMIN_EMPLOYEE_NUM` 未校验/转义直接拼入 SQL，含单引号会破坏语句。均为 root 输入，风险低但建议补齐。

### 次要

4. **similarity-tester 命名差异**：apt 装成功时 `make.sh` 跳过源码编译，Debian 包二进制名为 `sim_c++`/`sim_pasc`/`sim_lisp`，而 `sim.sh` 查找 `sim_cc`/`sim_pas`/`sim_scm`，会回退到 `sim_text` 纯文本比对，C++/Pascal/Scheme 查重精度下降（不致命）。
5. **uninstall-full 清理遗漏**：`make.sh` 源码路径安装的 `/usr/bin/sim_text` 不在 `uninstall-full.sh:111` 的删除列表；`ensure_commands` 创建的 gmcs/lua/luac/f95 符号链接也未清理。
6. **重复部署重置清单**：`capture_deployment_state` 每次 `rm -rf` 状态目录，二次部署后包差分为空，`uninstall-full` 将无法移除首次部署安装的软件包。
7. **deploy.sh 先写凭据后安装**：安装失败时 `/root/zstuoj-deploy-credentials.txt` 已生成，内容可能与实际状态不符。
8. **两个卸载脚本行为不对称**：`uninstall.sh` 默认不删 `/usr/bin/judged` 等二进制、凭据文件、状态目录（`uninstall-full.sh` 会删），与其"保守卸载"定位一致但建议在 docs 中说明差异。
9. **其他**：systemd 单元设置 `LANG=zh_CN.UTF-8` 但未 locale-gen；`employee_num` 列未同步进 `db.sql`（AGENTS.md 要求结构变更同步 db.sql）；`uninstall-full` 的 `apt-get purge` 会连带移除依赖清单包的后装软件（脚本说明已部分提示）；两个卸载脚本均不恢复 Nginx 默认站点（输出中已明示）。

## 遗留问题与后续建议

- 完整端到端验证需在干净的 Ubuntu 22.04/24.04 虚拟机上实际执行 `deploy.sh` 与两种卸载流程，本次未执行（开发机禁止运行部署脚本）。
- 建议优先处理问题 1（移除或注明 Docker 选项）、2（卸载时清理 iptables 规则）、3（补齐输入校验），其余按需修复。