# Modern OJ — V1.0 发布验收与运维交付手册

> 发布日期：2026-11-26
> 版本基线：`1.0.0`（R0–R4 Release Readiness）
> 实施计划：[v1_0_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v1_0_implementation_plan.md)
> 架构与运行手册：[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [backup-restore-and-rollback.md](file:///home/awdec/myoj/docs/runbooks/backup-restore-and-rollback.md) · [judge-threat-model-and-hardening.md](file:///home/awdec/myoj/docs/runbooks/judge-threat-model-and-hardening.md)

## 1. V1.0 核心交付总览（R0 – R4）

| 阶段 | 主题 | 状态 | 核心交付与验收文件 |
|---|---|---|---|
| **R0** | 训练总览首页与命令面板 | **已验收** | `/` 总览页、全局 `Ctrl/Cmd+K` 命令面板、`GET /api/v1/stats/judge-activity`、首屏包体积门禁（见 [v1_0_r0_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r0_report.md)） |
| **R1** | 防滥用配额与内容安全 | **已验收** | 单用户并发上限（`SUBMIT_MAX_IN_FLIGHT=3`）与日配额（`SUBMIT_DAILY_QUOTA=200`）、前后端 HTML/Markdown 白名单清洗（见 [v1_0_r1_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r1_report.md)） |
| **R2** | 最小权限拆分与沙箱红队复审 | **已验收** | PostgreSQL 三角色拆分（`oj_migrator` / `oj_app` / `oj_worker`，[00013_least_privilege_roles.sql](file:///home/awdec/myoj/db/migrations/00013_least_privilege_roles.sql)）、`ProcLimit=8` 运行时收紧与 `go-judge` 红队回归（见 [v1_0_r2_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r2_report.md)） |
| **R3** | 联合备份恢复与监控告警 | **已验收** | [backup-all.sh](file:///home/awdec/myoj/scripts/backup-all.sh)、[restore-all.sh](file:///home/awdec/myoj/scripts/restore-all.sh)、[backup-tool](file:///home/awdec/myoj/apps/api/cmd/backup-tool/main.go)、[alerts.yaml](file:///home/awdec/myoj/infra/monitoring/alerts.yaml) 及宿主机 `make backup-drill` 全流程演练（见 [v1_0_r3_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r3_report.md)） |
| **R4** | 性能基准、跨浏览器回归与签收 | **已验收** | [loadtest-k6.js](file:///home/awdec/myoj/scripts/loadtest-k6.js)、[bench-mixed-api.py](file:///home/awdec/myoj/scripts/bench-mixed-api.py)（`p95 <= 5.90ms`）、三浏览器 E2E（48 passed / 3 skipped）与 CWV 实测达标、版本号升级 `1.0.0`（见 [v1_0_r4_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r4_report.md)） |

---

## 2. 生产部署与上线前强制检查清单

1. **数据库角色初始化（首次建库前）**：
   - 使用高权限引导账号设置 `OJ_MIGRATOR_PASSWORD`、`OJ_APP_PASSWORD`、`OJ_WORKER_PASSWORD`（`APP_ENV=production` 禁止使用开发默认口令），执行 `bash scripts/init-db-roles.sh`。
2. **迁移与分角色连接串**：
   - `migrate` 服务使用 `MIGRATOR_DATABASE_URL`（`oj_migrator`）；
   - `api` 服务使用 `APP_DATABASE_URL`（`oj_app`），配置 `COOKIE_SECURE=true`、`SUBMIT_MAX_IN_FLIGHT`、`SUBMIT_DAILY_QUOTA`；
   - `judge-worker` 服务使用 `WORKER_DATABASE_URL`（`oj_worker`），确保 Worker 对用户、会话、邀请码及审计表零权限。
3. **沙箱与网络隔离**（[compose.prod.judge.yaml](file:///home/awdec/myoj/infra/compose.prod.judge.yaml)）：
   - `go-judge` 不得映射任何宿主机公网端口，仅挂载 `judge_sandbox`（`internal: true`）并强制开启 `-auth-token=${JUDGE_TOKEN}`；
   - 宿主机开启 cgroup v2（`memory`、`pids`）、`memorySwapLimitEnabled`、`seccomp` 与 `fixSymlinkEscape`。
4. **监控与备份**：
   - 将 [alerts.yaml](file:///home/awdec/myoj/infra/monitoring/alerts.yaml) 加载至 Prometheus/Alertmanager，分别抓取 `API_METRICS_ADDR`（`127.0.0.1:9090`）与 `WORKER_METRICS_ADDR`（`127.0.0.1:9091`）；
   - 定期执行 [backup-all.sh](file:///home/awdec/myoj/scripts/backup-all.sh) 并将 `0600` 备份产物离线/跨区存储，大版本升级前执行 [backup-drill.sh](file:///home/awdec/myoj/scripts/backup-drill.sh)。

---

## 3. 版本信息

- Go 服务共享版本（[version.go](file:///home/awdec/myoj/internal/version/version.go)）：`1.0.0`
- Web 应用包版本（[package.json](file:///home/awdec/myoj/apps/web/package.json)）：`1.0.0`
