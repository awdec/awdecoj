# AGENTS.md

本文件为在此仓库中工作的编码代理提供指引。

## 项目概述

HUSTOJ-lite：基于 HUSTOJ 精简维护的在线评测系统（OJ），传统单体架构：

- **Web 层**：PHP（Nginx + PHP-FPM），负责页面、账户、题库、比赛、后台管理。
- **判题层**：C/C++ 守护进程。`judged` 调度判题任务，`judge_client` 编译、运行选手代码并写回结果。
- **数据层**：MariaDB/MySQL，初始化脚本为 `src/install/db.sql`。
- 默认本机判题，不使用 Docker。

## 目录结构

```text
deploy.sh                  # 推荐部署入口（包装 install.sh，参数校验与凭据生成）
install.sh                 # Ubuntu 22.04/24.04 安装脚本
uninstall.sh               # 安全卸载（--purge 才会删数据）
uninstall-full.sh          # 受管卸载（按安装清单清理）
data/                      # 题目测试数据目录，仓库中为空；部署后使用 /home/judge/data/
etc/                       # 判题配置示例
docs/                      # 部署、架构、Web 文件说明（改动前先读相关文档）
src/
├── core/
│   ├── judged/            # 判题调度守护进程（judged.cc、judgehub.cc）
│   ├── judge_client/      # 编译/运行/资源限制/比对（judge_client.cc、okcalls*.h 系统调用白名单）
│   ├── sim/               # 代码相似度检测（sim_3_01、sim.sh）
│   └── make.sh            # 编译全部核心并安装到 /usr/bin（需 root）
├── install/               # 部署资源：db.sql、judge.conf、bak.sh、oomsaver.sh、java0.policy
└── web/                   # PHP 站点根目录
    ├── include/           # 配置、数据库连接、权限、会话、CSRF、公共函数
    ├── admin/             # 后台管理，按功能域分子目录：problem/ user/ news/ contest/，框架公共页留根目录
    ├── theme/             # 唯一主题（原 template/syzoj，已合并 bs3 共享资源）
    ├── lang/              # 语言文本
    └── ace/ kindeditor/ mergely/ bootstrap/ ...  # 前端第三方资源
```

## 构建与验证

仓库没有自动化测试套件。按改动范围验证：

- **PHP 改动**：对每个修改过的文件跑 `php -l <file>` 做语法检查；功能正确性需在部署实例上手工验证（浏览器走通相应页面/表单）。
- **判题核心改动**：在 `src/core/judged/` 或 `src/core/judge_client/` 下执行 `make`（需要 g++ 与 MariaDB 开发头文件/库，如 `libmariadb-dev`）。`make clean` 可清理产物。
- `src/core/make.sh` 会编译并 `cp` 到 `/usr/bin`、安装系统软件包——这是**系统级安装操作**，不是日常开发构建命令，未经用户确认不要执行。
- 修改数据库结构时同步更新 `src/install/db.sql`，并考虑对已有部署的迁移影响。

## 部署相关（高风险，须谨慎）

- **安装/卸载脚本默认冻结，只有用户人为指定需要更新时才更新**：`deploy.sh`、`install.sh`、`uninstall.sh`、`uninstall-full.sh` 四个脚本**不随功能开发、前端重构、目录结构变化或文档变化同步修改**。只有当用户在当前任务中**明确、人为指定**需要更新安装/卸载脚本时，才允许改动；方案、分批计划、决策记录里已列出的脚本改动项（如 rsync 同步清单调整、新增 `--include` 规则）**不构成授权**，未经指定一律跳过，并在工作报告/执行台账中登记为「待用户指定」的遗留项。未获指定时仍可完成设计结论、文档说明与待办清单，但不得落盘修改脚本文件本身。
- 上条只约束**修改**脚本文件；`src/install/db.sql` 等部署资源不属于该范围，数据库结构变更仍按「构建与验证」章节同步更新。
- **运行**脚本另按下列高风险约定执行，与是否允许修改无关。
- `deploy.sh` / `install.sh` 面向**干净的 Ubuntu 22.04/24.04 服务器**：安装 Nginx、PHP-FPM、MariaDB、memcached，改写 PHP 全局配置，移除 Nginx 默认站点，注册 `hustoj-judged` systemd 服务与 cron 任务。**不要在开发机上随意运行**，执行前必须获得用户明确确认。
- `uninstall.sh --purge` 会删除数据库与题目数据，属破坏性操作，同样须先确认。
- 部署后判题服务状态：`sudo systemctl status hustoj-judged`。

## 配置与敏感信息

- `src/web/include/db_info.inc.php` 是全局运行时配置（数据库凭据等），由部署脚本从 `db_info.inc.php.example` 生成。**仓库中只应有 `.example` 模板**；不要提交真实的 `db_info.inc.php`、生产配置、测试数据、用户上传文件或备份。
- 判题运行配置：仓库示例在 `src/install/judge.conf`（部署后位于判题 home，默认 `/home/judge/etc/judge.conf`）。关键项如 `OJ_LANG_SET`、`OJ_OI_MODE`、`OJ_COMPILE_CHROOT`、`OJ_SHM_RUN` 等直接影响判题行为。
- 语言编号等常量定义在 `src/web/include/const.inc.php`，Web 端与判题端需保持一致。

## 代码约定

- Web 页面遵循现有模式：页面入口 `xxxpage.php` + 处理逻辑 `xxx.php`；公共逻辑放 `include/`，通过 `require_once` 引入。
- 后台与状态变更操作必须保留 CSRF 校验：GET 用 `include/check_get_key.php`，POST 用 `include/check_post_key.php`；权限检查沿用现有 session/privilege 机制，不要绕过。
- 数据库访问沿用 `include/` 中现有连接与查询方式；用户输入必须转义/参数化，输出到 HTML 时注意 XSS。
- 前端改动在 `theme/` 主题内进行；`ace/`、`kindeditor/`、`bootstrap/` 等为第三方资源，不要手工修改。
- 判题核心是安全敏感代码：`judge_client` 以受限权限运行**不可信的选手代码**。修改 `okcalls*.h` 系统调用白名单、ptrace 逻辑、chroot、时间/内存限制或 `java0.policy` 时，须评估沙箱逃逸风险并保持各架构白名单（x86/64、arm、aarch64、mips、loongarch64）的一致性。
- 当前范围不含训练队管理、打卡、画像、推荐、AI 辅助、外部平台同步、Docker 判题、成就系统（比赛前三/月度之星结算）；不要重新引入这些已移除的功能。

## 工作报告

每次工作完成后，必须撰写工作报告：

- 报告存放在根目录 `report/<当天日期>/` 下（日期格式 `YYYY-MM-DD`，如 `report/2026-11-17/`），文件为 Markdown 格式。
- 若当天的日期文件夹不存在，先创建它，再写入报告。
- 同一天多次工作时，在当天文件夹内新增报告文件（可用时间或任务名区分，如 `1430-fix-csrf.md`），不要覆盖已有报告。
- 报告内容应包含：本次任务目标、所做改动（涉及文件）、验证方式与结果、遗留问题或后续建议。

## 文档

行为或结构变化时同步更新 `docs/` 下相关文档（`deployment.md`、`technology-architecture.md`、`web-php-files.md` 等）与 `README.md`。文档使用中文。