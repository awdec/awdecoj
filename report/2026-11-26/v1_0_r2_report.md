# V1.0 R2 阶段验收报告（最小权限拆分与沙箱红队复审）

日期：2026-11-26  
阶段：V1.0 Release Readiness — R2  
对应计划：[v1_0_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v1_0_implementation_plan.md) §3

## 1. 交付摘要

1. **PostgreSQL 三角色最小权限拆分**：
   - 新增迁移 [00013_least_privilege_roles.sql](file:///home/awdec/myoj/db/migrations/00013_least_privilege_roles.sql)，基于 `current_schema()` 幂等创建非超级用户角色 `oj_migrator`、`oj_app` 与 `oj_worker`（含 `-- +goose Down` 回滚）。
   - 新增 [roles.go](file:///home/awdec/myoj/db/migrations/roles.go)、`apps/api/cmd/migrate` 的 `-init-roles` 模式（[main.go](file:///home/awdec/myoj/apps/api/cmd/migrate/main.go)）与初始化脚本 [init-db-roles.sh](file:///home/awdec/myoj/scripts/init-db-roles.sh)（对应 `make db-init-roles`）：
     - `APP_ENV=production` 时强制校验 `OJ_MIGRATOR_PASSWORD`、`OJ_APP_PASSWORD`、`OJ_WORKER_PASSWORD` 非空且不得为开发默认密码，通过事务级 `pg_advisory_xact_lock(92847101)` 与 `set_config` + `format(%L)` 安全设置口令并授予 `CONNECT` / schema 权限。
   - 生产编排切换分角色 DSN：
     - [compose.prod.app.yaml](file:///home/awdec/myoj/infra/compose.prod.app.yaml)：`migrate` 强制要求 `MIGRATOR_DATABASE_URL`，`api` 强制要求 `APP_DATABASE_URL`（并补齐 `SUBMIT_MAX_IN_FLIGHT` / `SUBMIT_DAILY_QUOTA` 环境变量）。
     - [compose.prod.judge.yaml](file:///home/awdec/myoj/infra/compose.prod.judge.yaml)：`judge-worker` 强制要求 `WORKER_DATABASE_URL`。
     - [.env.example](file:///home/awdec/myoj/.env.example) 补充角色密码与分角色 DSN 示例。

2. **三角色权限矩阵**：
   - **`oj_migrator`**（`NOSUPERUSER NOCREATEDB NOCREATEROLE`）：目标 schema `USAGE, CREATE` 与现有表/序列 `ALL PRIVILEGES`，负责 DDL 迁移；并通过 `ALTER DEFAULT PRIVILEGES FOR ROLE oj_migrator` 默认拒绝后续新建表对 `PUBLIC` / `oj_app` / `oj_worker` 开放权限。
   - **`oj_app`**（API 运行时角色，无 DDL / 无关键表 `DELETE`）：
     - `SELECT, INSERT, UPDATE`：`problems`, `test_sets`, `test_case_manifests`, `submissions`, `judge_attempts`, `rejudge_batches`, `users`, `user_sessions`, `invitation_codes`
     - `SELECT, INSERT`：`problem_versions`, `problem_tags`, `sample_runs`, `solution_verifications`, `audit_logs`
     - `SELECT, INSERT, UPDATE, DELETE`：`outbox_events`, `user_roles`
     - `SELECT`：`test_cases`, `submission_test_results`, `goose_db_version`
     - 序列：`USAGE, SELECT`
   - **`oj_worker`**（Judge Worker 角色，与用户/会话/邀请码/审计完全隔离）：
     - `SELECT`：`problems`, `problem_versions`, `test_sets`, `test_case_manifests`
     - `SELECT, UPDATE`：`submissions`, `rejudge_batches`, `solution_verifications`
     - `SELECT, INSERT, UPDATE`：`judge_attempts`
     - `SELECT, INSERT, DELETE`：`submission_test_results`
     - `SELECT, UPDATE, DELETE`：`sample_runs`
     - **零权限（`REVOKE ALL`）**：`users`, `user_sessions`, `user_roles`, `invitation_codes`, `audit_logs`, `outbox_events`, `problem_tags`, `test_cases`, `goose_db_version` 及全部序列。

3. **沙箱运行时加固与红队回归套件**：
   - [runner.go](file:///home/awdec/myoj/services/judge-worker/internal/runner/runner.go) 将 C++20 与 Python 3 的运行期（非编译期）`ProcLimit` 从 `64` / `32` 收紧至 `8`，编译阶段保持 `64` / `32` 以避免影响 `g++` / `py_compile`。
   - [client.go](file:///home/awdec/myoj/services/judge-worker/internal/judge/client.go) 在 `ConfigInfo` 中补充 `FixSymlinkEscape` 字段解析。
   - 新增独立红队集成测试 [sandbox_redteam_test.go](file:///home/awdec/myoj/services/judge-worker/internal/runner/sandbox_redteam_test.go) 与核验脚本 [verify-sandbox-redteam.py](file:///home/awdec/myoj/scripts/verify-sandbox-redteam.py)（对应 `Makefile` 新增目标 `make verify-sandbox`）。

## 2. 验证结果

### 2.1 数据库最小权限集成测试

- [least_privilege_test.go](file:///home/awdec/myoj/services/judge-worker/internal/store/least_privilege_test.go)（`TestWorkerRoleLeastPrivilege`）以真实 TCP 连接身份 `oj_worker`（`current_user = session_user = 'oj_worker'`）连接隔离测试 schema：
  - `SELECT` `users` / `user_sessions` / `user_roles` / `invitation_codes` / `audit_logs` / `outbox_events` / `problem_tags` / `test_cases` / `goose_db_version`，`INSERT` `users` / `problems`，`UPDATE problems`，`DELETE FROM submissions`，`CREATE TABLE` 均被 PostgreSQL 拒绝，返回 SQLSTATE `42501`（`insufficient_privilege`）。
  - 真实 Worker 业务链路（`ActiveTestSet`、`TestSetManifests`、`Claim`、`UpdateStage`、`ExtendLease`、`Finish`、`CountByStatus`）以 `oj_worker` 身份全部执行成功。
- [postgres_least_privilege_test.go](file:///home/awdec/myoj/apps/api/internal/store/postgres_least_privilege_test.go)（`TestProvisionRolesRejectsWeakProductionSecrets`、`TestPostgresAppRoleLeastPrivilege`）：
  - 验证生产模式空密码及开发默认口令被拒绝；
  - 验证 `oj_app` 可正常执行 `GetProblem`、`CreateSubmissionForUser`，同时 `CREATE TABLE`、`DROP TABLE problems` 及对 `audit_logs` / `users` / `user_sessions` / `submissions` 的 `DELETE` 均返回 SQLSTATE `42501`。

### 2.2 沙箱红队回归（本地真实 `go-judge v1.14.1`）

运行 `python3 scripts/verify-sandbox-redteam.py` 与 `REQUIRE_JUDGE_TESTS=1 go test -count=1 ./services/judge-worker/internal/runner/...`（`TestSandboxRedTeamIsolation`）：

| 测试项目 | 载荷与方式 | 实际观察结果 |
|---|---|---|
| 生产编排核查 | 校验 `infra/compose.prod.judge.yaml` | `internal: true`、`cap_drop: [ALL]`、`cgroup: private`、`WORKER_DATABASE_URL`、`-auth-token` 强制开启、无公网/宿主机 `ports:` 暴露 |
| 运行时隔离基线 | `GET /config` | `cgroupType: 2`，`cgroupControllers: ["memory", "pids"]`，`seccomp: true`，`memorySwapLimitEnabled: true`，`fixSymlinkEscape: true` |
| 外网与回环访问禁用 | Python3 / C++20 `connect()` 至 `1.1.1.1:80`、`169.254.169.254:80`、`127.0.0.1:5432` | 全部被拦截（`OSError` / `errno=101 ENETUNREACH`，C++20 判为 `RE`） |
| cgroup v2 内存炸弹 | C++20 逐页写入 128MiB / Python3 `bytearray(128MiB)`，限额 32MiB | 均被 cgroup v2 立即终止，判为 `MLE`（`Memory Limit Exceeded`，`memory=33570816 bytes`） |
| cgroup v2 PID/fork 炸弹 | C++20 `while(true) fork()` 与 Python3 `os.fork()` 循环 | C++20 安全判 `TLE`，Python3 进程数被 `ProcLimit` 截断（`procPeak <= 4`，`OSError errno=11 EAGAIN`） |
| 文件描述符限制 | 循环 `open('/dev/null', O_RDONLY)`（2000 次） | 被 `RLIMIT_NOFILE = (256, 256)` 拦截在第 253 个句柄（`errno=24 EMFILE`） |
| Symlink 逃逸与宿主机敏感文件探测 | 创建 `/etc/passwd` 与 `/etc/shadow` symlink + `copyOut`，探测 `/proc/1/environ`、`/var/run/docker.sock`、宿主机工作区路径及 C++ `#include "/etc/shadow"` | `/etc/passwd` 仅见 2 行伪容器配置；其余路径均返回 `ENOENT`/`EACCES`；`copyOut` 未带出符号链接目标；`#include "/etc/shadow"` 判 `CE` |
| 攻击后沙箱可用性 | 红队载荷后立刻运行 C++20 与 Python3 `A+B` | 均立即返回 `AC` |

### 2.3 全量 Go 与脚本命令结果

1. `gofmt -l db/ apps/ services/`：无输出（全部格式一致）。
2. `go vet ./...`：通过。
3. `REQUIRE_DB_TESTS=1 REQUIRE_JUDGE_TESTS=1 TEST_DATABASE_URL="postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable" go test -count=1 ./...`：全部有测试的包通过（含 `apps/api/internal/auth`, `config`, `httpserver`, `ratelimit`, `sanitize`, `session`, `store`, `internal/objstore`, `redisclient`, `cmd/devredis`, `testset`, `services/judge-worker/cmd/worker`, `config`, `judge`, `runner`, `store`, `testsetcache`, `tests`）。
4. `go build ./...`：通过。
5. `python3 scripts/verify-sandbox-redteam.py`：全部 7 项断言通过，输出 `SANDBOX_REDTEAM_PASS`。
6. `DATABASE_URL="postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable" go run ./apps/api/cmd/migrate -status`：`00001`–`00013` 全部已应用。

## 3. 说明与后续

- 本次 R2 改动未修改前端 JS/TS 文件；`-race` 检测、容器化双隔离网络 Docker Compose 整栈冷启动及 `make check`（需宿主机 Node/pnpm 与 GCC 环境）可在 R3/R4 宿主机环境中复验。
