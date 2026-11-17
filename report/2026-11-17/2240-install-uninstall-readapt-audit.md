# 安装/卸载脚本与当前项目适配性复审

## 任务目标

用户要求阅读分析当前 `deploy.sh`、`install.sh`、`uninstall.sh`、`uninstall-full.sh` 是否仍适配项目现状（今日经历主题归位、admin 目录重组、路由改造、成就系统等大量变更）。本次为只读分析，未修改任何脚本，未执行部署/卸载。

## 验证方式与结果

- 通读四个脚本全文；`bash -n` 全部通过。
- 逐项实测 `deploy.sh` `check_project_files` 的 8 个必需路径：7 个存在，**`src/web/theme/jquery.min.js` 缺失**（根层副本已在主题归位时删除，见 `docs/web-directory-reorganization.md:377`，实际文件在 `theme/js/jquery.min.js`）。
- 用临时目录实测 `tar --exclude='run*'` 行为：`src/core/sim/sim_3_01/runs.c`、`runs.h` 确实被排除（`add_run.c` 不受影响），而 sim 的 Makefile 依赖这两个文件。
- 核对 `db.sql`（237 行）：头部 `create database if not exists jol ;`/`use jol;` 与 install.sh sed 匹配；`users`（group_name/activecode/month_ac）、`solution`（pass_rate）、`achievement` 表与脚本 SQL 一致；`employee_num` 仍仅靠 `apply_schema_fixes` 的 ALTER 补齐，未进 db.sql。
- 核对 `judge.conf` 全部 13 个 sed 目标键、`db_info.inc.php.example` 全部 8 个 sed 模式均存在/匹配；本机 PHP-FPM 配置即 install.sh 改写成物，间接验证 sed 模式有效。
- 语言集合 `0-10,12-22` 与 `const.inc.php` 语言表逐一对应，所需运行时（guile-3.0、clang、lua5.4、nodejs、golang-go、sqlite3、gfortran、octave、gnucobol、r-base、mono-devel、gnustep、fp-compiler 等）均在 apt 列表；`ensure_commands` 补 gmcs/lua/luac/f95 链接。
- `make.sh` 产物与 systemd 单元、卸载二进制清单对应（缺 sim_text，见下）；`judged.cc:826` pid 路径、`:837` iptables 先删后加逻辑与卸载脚本按 UID 1536 清理闭环。
- cron 三脚本 `bak.sh`/`oomsaver.sh`/`settle.php` 均存在；settle.php 有 CLI 守卫且自带 achievement/month_ac 幂等迁移，覆盖"已存在数据库跳过 db.sql 导入"的升级场景。
- 管理员哈希（md5→sha1+4 位 salt→base64，恰 32 字符）与 `my_func.inc.php:472-495` pwGen/pwCheck 一致，适配 `users.password varchar(32)`。
- 复核今日早先报告 `audit-install-uninstall-scripts.md`：其"Docker 选项失效""iptables 残留不清理"两大问题在当前代码中已修复；其"check_project_files 全部存在"的结论已因 jquery 归位而失效。

## 结论

**install.sh / uninstall.sh / uninstall-full.sh 主体仍适配；deploy.sh 存在一处硬性失配，当前仓库下会在预检阶段直接拒绝部署。**

### 阻断项

1. `deploy.sh:155` 要求 `src/web/theme/jquery.min.js`，该文件已删除（实际在 `theme/js/jquery.min.js`）。`check_project_files` 实测缺失 → die。修复只需改路径或删除该检查项。

### 较重要

2. `install.sh:149` `--exclude='run*'` 误排除 sim 源码 `runs.c/runs.h`（已实测）。apt 装不上 similarity-tester 时，`make.sh` 源码编译兜底会缺文件失败并中断安装。平时 apt 成功故不触发，属潜在故障。
3. `sync_project` 为 tar 覆盖式同步，只增改不删除：在旧布局的 `/home/judge` 上重复部署时，重组前的旧文件（admin 根目录旧页面、旧 template/ 等）残留，可能绕过新页面的安全修复。全新安装不受影响。

### 次要（多为早先审计遗留、仍未修）

4. `uninstall-full.sh:114` 二进制清单缺 `/usr/bin/sim_text`；`ensure_commands` 创建的 gmcs/lua/luac/f95 符号链接也不清理。
5. `install.sh` `validate_inputs` 未校验 `DB_NAME`/`ADMIN_EMAIL`/`ADMIN_EMPLOYEE_NUM`（root 输入，低风险；绕过 deploy.sh 直接跑 install.sh 时 DB_NAME 无校验）。
6. `employee_num` 未同步进 `db.sql`（AGENTS.md 要求结构变更同步）。
7. 重复部署 `capture_deployment_state` 重置包清单，二次部署后 uninstall-full 无法移除首次安装的软件包。
8. `deploy.sh` 先写凭据后安装，失败时凭据文件可能与实际状态不符。
9. systemd 单元 `LANG=zh_CN.UTF-8` 未 locale-gen（轻微）。
10. 未跟踪的开发上传文件 `src/web/upload/127.0.0.1/...` 会被 tar 一并同步到生产（仓库卫生问题，可在 sync_project 加排除）。

## 遗留问题与后续建议

- 建议优先修问题 1（一行路径），随后处理 2（排除规则改为锚定目录名，如 `--exclude='./run*'` 不可行——run 目录在 INSTALL_HOME 下而非仓库内，实际可直接去掉 `run*` 排除或改为更精确模式）与 3（同步前清理或改用 rsync --delete 类策略，需评估对 /home/judge 下数据目录的影响）。
- 完整端到端验证仍需干净 Ubuntu 22.04/24.04 虚拟机执行 deploy.sh 与两种卸载流程；开发机禁止运行部署脚本，本次未执行。