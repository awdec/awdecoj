# 腾讯云轻量双机部署：判题机沙箱权限修复与双机联调报告

> 日期：2026-12-23
> 部署版本：`v1.0.6`（同版本离线包提交 `c0201f07e6f3fab2b415e20e327bfb877a11eade`）
> 关联计划：[`ToDoList/2026-12-23/lighthouse_judge_sandbox_and_deploy_plan.md`](../../ToDoList/2026-12-23/lighthouse_judge_sandbox_and_deploy_plan.md)
> 关联脚本与文档：`scripts/lighthouse-diagnose.py`、`scripts/lighthouse-start.sh`、`docs/runbooks/tencent_lighthouse.md`

## 1. 阻塞问题根因分析

在判题机 `oj-judge`（Ubuntu 24.04 LTS，`linux 6.8.0-138-generic`，`apparmor 4.0.1`）以非特权模式（`privileged: false`、`cgroup: private`）运行 `criyle/go-judge:v1.14.1` 时，预创建沙箱子容器（prefork）依次命中三层内核/运行时限制：

1. **嵌套 User Namespace UID 0 映射能力限制**：Linux 5.12+ 向新 `user_namespace` 写入包含父命名空间 UID 0 映射的 `uid_map` 时要求具备 `CAP_SETFCAP`，原配置仅授予 `SYS_ADMIN, SETUID, SETGID, SYS_CHROOT, KILL`，导致 `fork/exec /proc/self/exe: operation not permitted`。
2. **Ubuntu 24.04 `apparmor_parser 4.0.1` 组合重挂载标志互斥拆分缺陷**：`go-judge` 将只读挂载项重挂载为只读时传入 `flags = ro, nosuid, remount, rbind, rprivate`（`MS_RDONLY | MS_NOSUID | MS_REMOUNT | MS_BIND | MS_REC | MS_PRIVATE`）。经在判题机执行 `apparmor_parser -D rule-exprs -S` 反编译验证，`apparmor_parser 4.0.1` 将 `MS_NOSUID`（位 `\x02`）与 `MS_PRIVATE`（位 `\x13`）拆分进互斥的 DFA 子规则中（即便对无条件 `mount,` 规则亦不存在同时包含两者的分支），而内核 6.8 的 `aa_remount` 未剥离 `MS_PRIVATE`，导致任何 enforce 挂载规则均报 `info=failed flags match`。这也是 Ubuntu 24.04 官方为 `/etc/apparmor.d/linux-sandbox`、`crun`、`runc` 等沙箱运行时采用命名 `flags=(unconfined)` + `userns,` 策略的原因。
3. **外层容器 `/proc` 锁定遮蔽项触发内层 User Namespace `mnt_already_visible` 拦截**：Docker 默认在外层容器 `/proc/*` 上施加 `MNT_LOCKED` 遮蔽挂载；当 `go-judge` 在内层 `CLONE_NEWUSER + CLONE_NEWPID` 中挂载新的只读 `proc` 时，内核 VFS `mnt_already_visible()` 因外层存在被锁定的 `/proc` 子挂载而返回 `EPERM`（`init_fs: mount proc[ro]: mount: operation not permitted`）。通过为外层 `go-judge` 容器设置 `systempaths=unconfined` 解除外层预锁，再由 `go-judge` 自身的 `mount.prod.yaml`（`maskPath` + `proc[ro]` + `pivot_root`）在每个内层用户沙箱中独立施加 `/proc` 遮蔽与只读隔离。

## 2. 落地变更与持久化配置

在不开启 `--privileged`、不挂载宿主机 `/sys/fs/cgroup`、不暴露任何宿主机端口的前提下完成修复：

- **脚本与测试更新**：
  - `scripts/lighthouse-diagnose.py`：对齐 Ubuntu 24.04 沙箱运行时策略生成 `# Managed by myoj` 命名策略（含 ABI 4.0 `userns,`），在 `--probe-mount` 断网探测中加入 `systempaths=unconfined`，并扩展 `myoj-go-judge` 拒绝日志字段提取。
  - `scripts/lighthouse-start.sh`：
    - 新增 `--repair-sandbox`：先在断网临时容器内完成 3 秒预启动存活探针（`SANDBOX_PROBE_OK`），通过后才原子安装 root `0600` 的 `/etc/apparmor.d/myoj-go-judge`（确认 `apparmor.service` 开机自启）与 `/etc/myoj/judge-sandbox.yaml`（仅追加 `SETFCAP`、`apparmor=myoj-go-judge`、`systempaths=unconfined`），重建 `go-judge` 并校验 `judge-worker` 指标就绪。
    - 新增 `--web`：在 `API_CHECK_OK` 与 `JUDGE_CHECK_OK` 通过后，校验应用机 `/etc/myoj/certs/{fullchain.pem,privkey.pem}` 权限（`privkey.pem` root `0600`）、有效期与公私钥匹配，仅以 `--no-build --pull never --no-deps --no-recreate` 拉起 `web`（不重跑 `migrate`），并验证 `nginx -t`、HTTPS 健康检查与 `/metrics` `404`。
  - `tests/test_lighthouse_diagnose.py`、`tests/test_lighthouse_start.sh`：补齐 `--repair-sandbox` 与 `--web` 成功/失败分支单测。
  - `docs/runbooks/tencent_lighthouse.md`：同步 `--probe-mount`、`--repair-sandbox` 与 `--web` 操作流程。

## 3. 云端实机验证结果

1. **双机启动与健康检查（`bash scripts/lighthouse-start.sh --check` & `--diagnose`）**：
   - `oj-app`：`modern-oj-app-postgres-1`（healthy，仅绑定 `10.77.0.1:5432`）、`modern-oj-app-redis-1`（healthy，仅绑定 `10.77.0.1:6379`）、`modern-oj-app-api-1`（running，`healthz` `version=1.0.6`、`readyz` `database=up`）全部就绪（`API_CHECK_OK`）；库内 Goose 版本 `13`、题库 `59` 题、`admin` 账号 `ACTIVE`。
   - `oj-judge`：`judge-rootfs-init`（`Exited (0)`，`ROOTFS_OK`）、`go-judge`（`running`，`restarts=0`，`privileged=false`，`cgroupns=private`，`AppArmor=myoj-go-judge`，`PortBindings=0`）、`judge-worker`（`running`，已打印 `judge worker started` 且连接 `go-judge` `v1.14.1`，`:9091/metrics` 正常输出指标）全部就绪（`JUDGE_CHECK_OK`）。
   - 自启动与端口暴露核查：两机 `wg-quick@wg0`、`docker`（及判题机 `apparmor`）均为 `enabled`；两机均无 `5050`、`8080`、`9090`、`9091` 对外监听，`5432`/`6379` 仅绑定 `10.77.0.1`。
2. **判题机无状态红队沙箱与双语言实测（零业务库脏数据写入）**：
   - `judge_config`：`cgroupType=2`，控制器 `['cpu', 'cpuset', 'memory', 'pids']`，`seccomp=True`，`memorySwapLimitEnabled=True`，`fixSymlinkEscape=True`。
   - `cpp20_compile_and_run`：`g++ -std=c++20 -O2` 编译并运行 A+B 返回 `Accepted`（`stdout=42`）。
   - `python3_and_net_isolation`：Python 3 运行返回 `Accepted`；沙箱内向公网 `1.1.1.1:80`、云元数据 `169.254.169.254:80`、私网数据库 `10.77.0.1:5432` 与回环 `127.0.0.1:5050` 发起连接全部被阻断（`BLOCKED`）。
   - `cgroup_v2_mle`：分配 128 MiB 内存被 32 MiB 限额精确拦截，返回 `Memory Limit Exceeded`。
   - `cgroup_v2_fork_bomb`：32 次 `fork()` 被 `procLimit=4` 精确限制，`procPeak=4`。
   - `fd_symlink_and_host_secret_isolation`：`RLIMIT_NOFILE=(256, 256)`、伪造最小 `/etc/passwd`（2 行）、读取 `/etc/shadow` / `/proc/1/environ` / `/var/run/docker.sock` / `/etc/myoj/judge.env` 全部拒绝、`copyOut` 软链逃逸被拦截。

## 4. 备案期临时公网 IP 定向访问（过渡配置标注）

> **⚠️ 过渡配置提醒**：因域名与 ICP 备案尚在审核中，当前已在 `oj-app` 启用**临时自签 HTTPS（端口 `8443`）**供少量定向人员内测。该配置与正式目录完全隔离，未修改业务代码、未重打镜像、未削弱 `APP_ENV=production` / `COOKIE_SECURE=true` 门禁，且未监听公网 `80`/`443`。**域名及备案通过后必须按第 5 节切回正式配置并关闭 `8443` 防火墙规则。**

- **启用命令**：`bash scripts/lighthouse-start.sh --web-temp`（退出 0，输出 `WEB_TEMP_OK`）。
- **应用机临时文件（均带 `# Managed by myoj - TEMPORARY PRE-ICP CONFIG` 标记）**：
  - `/etc/myoj/certs-temp/{fullchain.pem,privkey.pem}`：30 天临时自签证书，包含 `oj-app` 公网 IPv4 与 `127.0.0.1` 的 `SAN`（未记录具体公网 IP 至仓库或报告；正式证书目录 `/etc/myoj/certs/` 保持未污染）。
  - `/etc/myoj/nginx-temp.conf`：基于 `infra/nginx/modern-oj.conf` 生成，移除 `listen 80` 与 `Strict-Transport-Security`（防止自签证书被浏览器 HSTS 锁死），将 `proxy_set_header Host $host;` 调整为 `$http_host` 以保留 `:8443` 并通过 API `CSRFProtect` 校验，其余限体、SSE、`/metrics` `404` 规则保持一致。
  - `/etc/myoj/web-temp.yaml`：通过 Docker Compose `!override` 仅映射 `8443:443` 并只读挂载上述临时证书与 Nginx 配置，拉起时使用 `--no-build --pull never --no-deps --force-recreate web`（未重启 `api`/`postgres`/`redis`，未触发 `migrate`）。
- **实机验证结果**：
  - `nginx -t` 通过，`modern-oj-app-web-1` `running`；
  - `ss -H -lntu` 确认宿主机新增监听仅 `0.0.0.0:8443` / `[::]:8443`，**未监听 `80` 或 `443`**，`5432`/`6379` 仍仅绑定 `10.77.0.1`；
  - `https://127.0.0.1:8443/api/v1/healthz` 与 `/readyz` 返回 `200`，`/metrics` 返回 `404`，响应头无 `Strict-Transport-Security`，携带 `Origin: https://127.0.0.1:8443` 的 `POST` 请求通过 API CSRF 校验。

## 5. 上线前三大专项验收结果（全部通过）

### 5.1 公网 `8443` 端到端全链路实测（`CLOUD_PUBLIC_E2E_PASS`）

从管理机经真实公网对 `https://<oj-app公网IP>:8443` 执行完整业务闭环验收（验收结束后清理临时账号、提交与临时邀请码，生产数据库恢复至初始基线 `1|59|0|0|1`）：

| 检查项 | 实测结果 |
|---|---|
| 公网端口暴露面 | `oj-app:8443` 可达；`80/443/5050/5432/6379/8080/9090/9091` 在两台云机公网全部关闭 |
| 入口与安全门禁 | `/` 返回 SPA `200`；`/api/v1/healthz` 返回 `1.0.6`、`/readyz` `database=up`；`/metrics` 返回 `404`；未登录 `/api/v1/problems` 返回 `401`；临时 `8443` 无 HSTS 头 |
| 注册、Cookie 与 CSRF | 临时一次性邀请码经公网 `:8443` 注册返回 `201`，签发 `Secure` `modern_oj_session` Cookie，带 `:8443` 的 `Origin` 通过 API CSRF 校验 |
| 题库与 COS 题面图片 | 题库返回全部 `59` 题；读取公开题 `ecnu-weights-ii` 的私有 COS 题面图片返回 `200`（`14571` 字节 `image/png`），未登录返回 `401`，错误 `problem` slug 返回 `404` |
| 样例自测与真实判题 | `P1001` 样例自测 `AC`（`2.27s`）；C++20 正式提交经实时 SSE 推送收到 `FINISHED / AC`（`6/6` 测试点，`4.68s`，含首次 COS 测试包下载）；Python 3 分别实测 `AC`（`3.18s`）与 `WA`（`3.19s`），响应无隐藏测试数据泄露 |
| Worker COS 缓存与登出 | 确认 `oj-judge` 的 `judge-worker` `/data/testset-cache` 已缓存 `4` 条 COS 对象；登出返回 `204`，原会话随后访问 `/api/v1/me` 返回 `401` |

### 5.2 联合定时备份、隔离恢复演练与双机健康巡检

通过新增的 [`scripts/lighthouse-ops.sh`](../../scripts/lighthouse-ops.sh)（配套单测 [`tests/test_lighthouse_ops.sh`](../../tests/test_lighthouse_ops.sh)）完成部署与实机验收：

- **每日联合冷备（`myoj-backup.timer`）**：在 `oj-app` 启用每日 `03:15` 定时备份（`/var/backups/modern-oj/` 权限 `0700`，保留最近 7 份）；首次实机备份耗时 `2m33s` 输出 `BACKUP_ALL_OK`（快照含 PostgreSQL 归档、13 表统计及 COS 全量测试集/用例/题面图片共 `2441` 个 SHA-256 校验文件）。
- **隔离恢复与篡改拒绝演练（`BACKUP_DRILL_PASS`）**：在不触碰 `modern_oj` 生产库与 COS 的前提下，使用上述快照在独立临时库 `modern_oj_restore_drill` 与临时本地对象目录中通过 `manifest_sha256`、`pg_restore_isolated_db`、`restore_objects_isolated`、`cross_media_reconcile`（13 表 + 2441 文件全量 SHA-256 对账）与 `negative_tamper_rejected`（注入篡改字节被校验拒绝）。
- **双机定时巡检与告警（`myoj-monitor.timer`）**：在 `oj-app` 与 `oj-judge` 启用每 5 分钟巡检（覆盖磁盘占比、WireGuard 隧道、容器与 AppArmor 状态、API/Worker 队列与租约指标、TLS 证书剩余有效期 `< 14 天` 预警与最近备份时效 `> 36 小时` 预警，支持 `/etc/myoj/alert-webhook.env` 接入外部 Webhook），实测输出：
  - `oj-app OK disk=13% pending=0 expired=0 outbox=0`
  - `oj-judge OK disk=20% profile=myoj-go-judge se=0 sandbox_errors=0`

### 5.3 双机顺序重启自恢复实测（`CLOUD_REBOOT_RECOVERY_PASS`）

依次重启 `oj-judge` 与 `oj-app` 主机并核验内核 `boot_id` 变更：
- `oj-judge` 重启后：`apparmor.service` 自动加载 `/etc/apparmor.d/myoj-go-judge`，`wg-quick@wg0` 双向隧道恢复（延迟 `< 2ms`，`0%` 丢包），`go-judge`（`privileged=false`、`AppArmor=myoj-go-judge`）与 `judge-worker` 自动就绪（`JUDGE_CHECK_OK`、`MONITOR_PAIR_OK`）。
- `oj-app` 重启后：`docker.service` 严格在 `wg-quick@wg0` 就绪后启动，`postgres`（`10.77.0.1:5432`）、`redis`（`10.77.0.1:6379`）、`api`（`1.0.6`）与临时 `web`（仅 `:8443`，未监听 `80`/`443`）全部自动恢复，公网 `https://<oj-app>:8443` 健康检查与 `/metrics` `404` 正常通过。

## 6. 剩余唯一主线（等待域名与 ICP 备案通过后切回正式配置）

1. **当前使用（备案期内）**：定向成员通过 `https://<oj-app公网IP>:8443`（配合云防火墙 `8443` 规则）正常使用；如需提前关闭临时入口可执行 `bash scripts/lighthouse-start.sh --web-temp-down`。
2. **正式切回（域名与备案通过后）**：
   - 将域名完整证书链与私钥上传至 `oj-app` 的 `/etc/myoj/certs/fullchain.pem` 与 `/etc/myoj/certs/privkey.pem`（`root:root`，私钥 `0600`）；
   - 在管理机运行 `bash scripts/lighthouse-start.sh --web`（将自动清理 `/etc/myoj/{web-temp.yaml,nginx-temp.conf,certs-temp}` 并重建 `web` 切回标准 `80/443` 与完整 HSTS，确认输出 `WEB_CHECK_OK`）；
   - 在腾讯云轻量防火墙**删除 `8443` 临时放行规则**，放行 `443`/`80`（并可按需配置 `/etc/myoj/alert-webhook.env` 告警推送及将 `/var/backups/modern-oj/` 快照定期异地备份）。
