# go-judge 生产威胁模型、最小权限与原生 Ubuntu 加固清单（V1.0）

> 适用范围：Modern OJ V1.0 正式生产环境（原生 Ubuntu 24.04 LTS）
> 关联配置：[`infra/compose.prod.app.yaml`](../../infra/compose.prod.app.yaml) · [`infra/compose.prod.judge.yaml`](../../infra/compose.prod.judge.yaml) · [`infra/judge/mount.prod.yaml`](../../infra/judge/mount.prod.yaml) · [`db/migrations/00013_least_privilege_roles.sql`](../../db/migrations/00013_least_privilege_roles.sql)
> 自动回归套件：`make verify-sandbox`（[`scripts/verify-sandbox-redteam.py`](../../scripts/verify-sandbox-redteam.py) + `TestSandboxRedTeamIsolation`）

## 1. 核心纵深防御原则

1. **物理 / 虚拟化双节点分离**：
   - **应用节点（App Node）**：部署 Nginx（TLS 1.2/1.3）、Go API、PostgreSQL 18、Redis 7。API 容器以只读根文件系统（`read_only: true` + `noexec,nosuid,nodev` `/tmp`）与非特权 UID `65532` 运行，**不含编译器、不含源码执行路径、不挂载沙箱网络**。
   - **判题节点（Judge Node）**：独立 Linux VM / 主机，仅运行 `judge-worker` 与 `go-judge`。
2. **数据库三角色最小权限隔离（V1.0 R2）**：
   - `oj_migrator`：仅用于启动迁移与 `testset-archive`；默认权限策略拒绝新表向 `PUBLIC` / `oj_app` / `oj_worker` 自动暴露。
   - `oj_app`：API 运行时最小 DML，无 DDL 权限，且禁止对 `users`、`user_sessions`、`invitation_codes`、`submissions`、`audit_logs` 执行 `DELETE`。
   - `oj_worker`：仅允许读取 `problems` / `problem_versions` / `test_sets` / `test_case_manifests` 并条件更新判题状态表；**对 `users`、`user_sessions`、`user_roles`、`invitation_codes`、`audit_logs`、`outbox_events` 零权限**（即便判题节点完全沦陷，攻击者也无法读取任何账号口令哈希、会话摘要或邀请码）。
3. **绝不使用 `--privileged`**：`go-judge` 采用 `cap_drop: [ALL]` 后仅授予 `SYS_ADMIN`、`SETUID`、`SETGID`、`SYS_CHROOT`、`KILL` 与 `cgroup: private`，并强制 `-no-fallback` 与 `-auth-token=${JUDGE_TOKEN}`。
4. **固化工具链根文件系统**：通过 [`Dockerfile.judge-rootfs`](../../infra/judge/Dockerfile.judge-rootfs) 构建只读 `/judge-rootfs` 卷挂载至沙箱，消除对宿主机 `/usr`、`/etc` 的直接暴露。

---

## 2. 威胁矩阵与缓解控制

| 威胁类别 | 攻击向量示例 | V1.0 生产缓解控制 | 验证方式 |
|---|---|---|---|
| **API 远程命令执行** | 构造恶意源码参数诱导 API 执行 shell | API 进程无任何 `os/exec` 调用；源码仅作为普通 UTF-8 文本入库 | 静态审查 + `contract_test.go` |
| **沙箱进程/Fork 炸弹** | `while(1) fork()` 或多线程耗尽宿主机 PID | `-no-fallback` 强制 cgroup v2 `pids` 控制器；用户程序运行期 `ProcLimit` 收紧至 **`8`**（编译阶段独立保留 `64`/`32`） | `make verify-sandbox`（`procPeak <= 4`） |
| **内存与 Swap 耗尽** | 分配数百 MiB 堆内存或触发 Swap 抖动 | cgroup v2 `memory.max` + `memory.swap.max` 严格限制在题目 `memory_limit_mb`；Worker 启动强校验 `MemorySwapLimitEnabled` | `mle.cpp` / `mle.py` + `make verify-sandbox` |
| **文件句柄耗尽** | 循环 `open()` 耗尽宿主 fd | 沙箱 `RLIMIT_NOFILE = (256, 256)` 限制单进程打开句柄数 | `make verify-sandbox`（`EMFILE` 拦截） |
| **Symlink 逃逸与敏感文件探测** | 创建指向 `/etc/shadow` 的符号链接并经 `copyOut` 带出，或 `#include "/etc/shadow"` | `go-judge` 开启 `fixSymlinkEscape: true`；沙箱仅挂载伪造 `containerPasswd.txt` 与只读 `/judge-rootfs`；`/proc/1/environ`、`/var/run/docker.sock` 均不可达 | `make verify-sandbox` |
| **沙箱外网 / 内网横向探测** | 连接 `1.1.1.1`、云元数据 `169.254.169.254` 或回环 `127.0.0.1:5432` | 每次执行处于独立无网卡 network namespace，`go-judge` 容器仅挂载 `internal: true` 的 `judge_sandbox` 网络 | `make verify-sandbox`（`ENETUNREACH`） |
| **单账号算力耗尽 / DoS** | 脚本高频刷提交塞满判题队列 | IP/会话 Redis 限流 + 单用户并发在途上限（`SUBMIT_MAX_IN_FLIGHT=3`）+ UTC 自然日配额（普通用户 `SUBMIT_DAILY_QUOTA=200`、出题人 `SUBMIT_DAILY_QUOTA_PROBLEM_SETTER=500`、管理员 `SUBMIT_DAILY_QUOTA_ADMIN=2000`）+ Outbox 分级队列隔离低优重判 | `r1-security-and-quota.spec.ts` + `postgres_quota_test.go` |
| **存储型 XSS / 危险协议** | 在题面、昵称、简介、邀请码备注或标签中注入 `<script>`、`onerror=`、`javascript:` | 后端 `internal/sanitize` 入库清洗 + 前端 `rehypeSanitizeProblemMarkdown`、`rehypeKatex(trust:false)` 与 `urlTransform` 双重白名单拦截 | `sanitize_test.go` + `problem-statement.test.tsx` + E2E |
| **ZIP 测试包上传攻击** | ZIP Slip（`../`）、符号链接、超大压缩炸弹 | 限制上传体 `≤ 64 MiB`（Nginx `66m` 精确仅对 `/admin/problems/{id}/testsets` 开放，其余路由 `256k`）、解压总大小 `≤ 256 MiB`、文件数 `≤ 400`，拒绝路径穿越与 symlink | `internal/testset` 单测 |
| **隐藏测试点数据泄露** | 通过公开 API、SSE 或测试点明细窃取隐藏用例 | `submission_test_results` 物理无输入输出列；管理端测试集详情仅返回 SHA-256 与字节数，仅 `isSample=true` 下发样例文本 | `verify-judge.py` 字段黑名单断言 |

---

## 3. 原生 Ubuntu 24.04 正式上线核查清单

在生产环境切流开放前逐项确认并打勾：

- [ ] `stat -fc %T /sys/fs/cgroup/` 输出为 `cgroup2fs`，`/sys/fs/cgroup/cgroup.controllers` 含 `cpu memory pids`
- [ ] Worker 启动日志确认 `seccomp=true`、`memorySwapLimitEnabled=true`、`fixSymlinkEscape=true`
- [ ] 已设置非默认高熵密码并执行 `APP_ENV=production ADMIN_DATABASE_URL=... bash scripts/init-db-roles.sh`
- [ ] `api` 使用 `oj_app`、`judge-worker` 使用 `oj_worker`、`migrate` 使用 `oj_migrator` 连接 PostgreSQL
- [ ] `JUDGE_TOKEN`、`POSTGRES_PASSWORD`、`REDIS_PASSWORD`、`OJ_ADMIN_PASSWORD` 及 S3 密钥均为 ≥ 32 字节随机值且未进入 Git
- [ ] 公网网卡未暴露 `5050`（go-judge）、`5432`（PostgreSQL）、`6379`（Redis）、`9090`/`9091`（Prometheus metrics）
- [ ] Nginx 已配置有效 TLS 证书，访问 `https://<domain>/metrics` 返回 `404`
- [ ] Prometheus 已加载 [`infra/monitoring/alerts.yaml`](../../infra/monitoring/alerts.yaml)
- [ ] 执行 `make verify-sandbox`、`make verify-judge`（21/21）、`make verify-rejudge` 与 `make backup-drill` 全部通过
