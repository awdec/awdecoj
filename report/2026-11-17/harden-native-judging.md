# 本机判题安全收紧与 Docker 选项移除

## 任务目标

按审查结论收紧本机判题模式：移除无法生效的 Docker 部署选项，堵住选手代码读取测试数据答案的泄露路径，强制 judge 用户 UID 与判题核心硬编码一致。

## 关键评估结论（与原提议的差异）

原提议考虑恢复 `OJ_COMPILE_CHROOT=1` 与 `OJ_PYTHON_FREE=0`，深入代码后决定**保持两者现状**：

- 编译子进程在 execvp 编译器前本就 `setuid(1536)`（judge_client.cc 编译分支），编译并非以 root 执行；数据权限收紧后编译期读答案的路径同样被关闭，编译 chroot 边际价值小，且 /usr bind 方式对 Go/Cobol/R 等扩展语言兼容性差、无法在本机实测。
- `copy_python_runtime` 仍面向 CentOS/旧 Ubuntu 路径（python2 分支、libgfortran.so.3、/usr/lib64/python3.6 等），在 Ubuntu 22.04/24.04 上不可靠，恢复 Python chroot 需重写并实测。
- 两处决策已在 install.sh 对应 sed 行加注释说明。
- 另发现原提议「data 目录改 www-data:www-data 750」会破坏 SPJ：`special_judge` 以 judge 身份直接读数据目录中的 outfile 与 ?pj 程序。改为**目录 751（可穿透不可列目录）+ 文件 640（judge 不可读）+ SPJ 临时授权/回收**的方案。

## 所做改动

### 部署脚本
- `deploy.sh`：移除 `--enable-docker` 选项、`OJ_ENABLE_DOCKER` 变量、校验、确认输出与导出。
- `install.sh`：
  - 移除 `ENABLE_DOCKER`/`DOCKER_ENABLED`、docker.io 安装分支、`maybe_enable_docker` 及调用；安装摘要固定输出「本机判题」。judge.conf 中 `OJ_USE_DOCKER=0` 等键的 sed 保留（核心仍读取）。
  - `ensure_judge_user`：已有 judge 用户 UID 不为 1536、或 1536 被其他用户占用时报错退出（judge_client 硬编码 setuid(1536)，原先会静默分配其他 UID 导致沙箱切错用户）。
  - `prepare_directories`：data 根目录改 `www-data:www-data` 751；对已有数据归一化（目录 751、文件 640、组 www-data，不改属主，避免 root 放置的 SPJ 变为 web 可写）。

### 判题核心
- `src/core/judge_client/judge_client.cc` `special_judge`：waitpid 后回收 SPJ 前授予 judge 组的临时权限（`chmod 640` + `chgrp www_uid`，覆盖 ?pj/infile/outfile；user.out 为选手自身输出，不在回收范围）。属 root 父进程的权限收紧操作，不涉及沙箱判定逻辑。

### Web 端（新上传数据按同样权限创建）
- `src/web/admin/problem_data.php`：数据目录 mkdir 0755→0751，上传文件 chmod 0644→0640。
- `src/web/admin/problem_add.php`：mkdir 显式 0751。
- `src/web/admin/problem_edit.php`：样例目录 mkdir 0751；`problem_edit_sync_sample` 写入后 chmod 0640。
- `src/web/include/problem.php` `mkdata`：写入后 chmod 0640。

### 运维脚本
- `src/install/bak.sh`：`umask 077`，备份（含全部数据与用户信息）不再 world-readable。

### 文档
- `docs/deployment.md`：新增「判题安全与数据权限」章节（UID 要求、权限模型、手工放置数据的归一化命令、SPJ 授权机制）；验收步骤引用该章节。
- `docs/technology-architecture.md`：「安全提示」补充本机判题隔离模型与残留风险。

## 验证方式与结果

- `bash -n`：deploy.sh、install.sh、bak.sh 通过。
- `php -l`：4 个改动的 PHP 文件全部通过。
- `make`（judge_client，本机 Ubuntu 22.04 + g++ 11 + libmariadb-dev）：编译通过，产物已清理。
- 临时目录模拟权限流程：归一化后目录 751/文件 640 → SPJ 授权 751 → 回收 640，`?pj` glob 正确匹配 spj/tpj，结果符合预期。
- 确认 judge_client 以 root 在 setuid 前 freopen 输入文件、ac/ 目录在 umask 0077 下创建（600/700），权限收紧不影响正常判题与查重路径。
- grep 确认 deploy.sh/install.sh 无 Docker 逻辑残留（仅保留 judge.conf 固定为本机模式的 sed）。

## 遗留问题与后续建议

- **需在部署实例实测**：普通题 AC/WA/RE、SPJ/TPJ 题判题、后台上传数据、Python/Java/Bash 等免 chroot 语言、重复部署时已有数据归一化。本机无判题运行环境，未做端到端验证。
- 残留风险（已写入文档）：免 chroot 语言可读系统 world-readable 文件与同 UID 并行判题工作目录；SPJ 执行期间（≤10 秒）被授权文件存在短暂可读窗口。彻底消除需 per-submission UID 或命名空间隔离，属后续工作。
- 手工经 FTP/scp 放置的数据需按文档执行归一化命令，否则权限不符合模型。
- 上次审查报告中的其余问题（iptables 规则残留与累积、uninstall-full 漏删 sim_text、DB_NAME/邮箱/学号校验缺口等）本次未处理。