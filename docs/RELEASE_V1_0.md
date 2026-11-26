# Modern OJ — V1.0 发布验收与运维交付手册

> 发布日期：2026-11-26
> 版本基线：`1.0.0`（Git Tag：`v1.0.0`，R0–R4 全量验收签收）
> 实施计划：[v1_0_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v1_0_implementation_plan.md)
> 终审报告：[v1_0_final_acceptance_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_final_acceptance_report.md)
> 架构与运行手册：[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [backup-restore-and-rollback.md](file:///home/awdec/myoj/docs/runbooks/backup-restore-and-rollback.md) · [judge-threat-model-and-hardening.md](file:///home/awdec/myoj/docs/runbooks/judge-threat-model-and-hardening.md)

## 1. V1.0 核心交付总览（R0 – R4 + 终审加固）

| 阶段 | 主题 | 状态 | 核心交付与验收文件 |
|---|---|---|---|
| **R0** | 训练总览首页与命令面板 | **已验收** | `/` 总览页、全局 `Ctrl/Cmd+K` 命令面板、`GET /api/v1/stats/judge-activity`、首屏包体积门禁 `≤ 250 KiB gzip`（见 [v1_0_r0_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r0_report.md)） |
| **R1** | 防滥用配额与内容安全 | **已验收** | 单用户并发上限（`SUBMIT_MAX_IN_FLIGHT=3`）与 UTC 日配额（`SUBMIT_DAILY_QUOTA=200`）、前后端 HTML/Markdown 白名单清洗（见 [v1_0_r1_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r1_report.md)） |
| **R2** | 最小权限拆分与沙箱红队复审 | **已验收** | PostgreSQL 三角色拆分（`oj_migrator` / `oj_app` / `oj_worker`，[00013_least_privilege_roles.sql](file:///home/awdec/myoj/db/migrations/00013_least_privilege_roles.sql)）、`ProcLimit=8` 运行期收紧与 `go-judge` 红队回归（见 [v1_0_r2_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r2_report.md)） |
| **R3** | 联合备份恢复与监控告警 | **已验收** | [backup-all.sh](file:///home/awdec/myoj/scripts/backup-all.sh)、[restore-all.sh](file:///home/awdec/myoj/scripts/restore-all.sh)、[backup-tool](file:///home/awdec/myoj/apps/api/cmd/backup-tool/main.go)、[alerts.yaml](file:///home/awdec/myoj/infra/monitoring/alerts.yaml) 及 `make backup-drill` 全流程演练（见 [v1_0_r3_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r3_report.md)） |
| **R4** | 性能基准、跨浏览器回归与签收 | **已验收** | [loadtest-k6.js](file:///home/awdec/myoj/scripts/loadtest-k6.js)、[bench-mixed-api.py](file:///home/awdec/myoj/scripts/bench-mixed-api.py)（`p95 <= 5.90ms`）、三浏览器 E2E 与 CWV 实测达标（见 [v1_0_r4_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r4_report.md)） |
| **终审** | 生产交付闭环与上线门禁加固 | **已验收** | 生产 Compose Redis 鉴权与 `OBJSTORE_*` 对齐、`Dockerfile.api` 5 二进制打包、Nginx `66m` 测试包上传专道、CI 生产编排与实 Redis 流测试门禁、`v13 -> v3 -> v13` 迁移回滚复验（见 [v1_0_final_acceptance_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_final_acceptance_report.md)） |

---

## 2. 生产部署与上线前强制检查清单

1. **数据库三角色初始化（首次建库或轮换密钥时）**：
   - 使用高权限引导账号设置非默认强口令 `OJ_MIGRATOR_PASSWORD`、`OJ_APP_PASSWORD`、`OJ_WORKER_PASSWORD`（`APP_ENV=production` 自动拒绝空口令与开发默认口令），执行：
     ```bash
     APP_ENV=production ADMIN_DATABASE_URL="$ADMIN_DATABASE_URL" bash scripts/init-db-roles.sh
     ```
2. **应用节点部署（[compose.prod.app.yaml](file:///home/awdec/myoj/infra/compose.prod.app.yaml)）**：
   - `migrate` 服务以 `MIGRATOR_DATABASE_URL`（`oj_migrator`）自动执行 `/usr/local/bin/migrate && /usr/local/bin/testset-archive`，将种子测试集幂等归档至私有对象存储；
   - `api` 服务以 `APP_DATABASE_URL`（`oj_app`）运行，强制 `COOKIE_SECURE=true`、`read_only: true`（配 `noexec,nosuid,nodev` `/tmp` 供大体积 multipart 临时缓冲）、带 `REDIS_PASSWORD` 的 `REDIS_URL` 以及与 Worker 一致的 `OBJSTORE_S3_*` 配置；
   - 首次激活线上 `admin` 账号并签发首批邀请码：
     ```bash
     docker compose -f infra/compose.prod.app.yaml exec -e OJ_ADMIN_PASSWORD="$STRONG_ADMIN_PASSWORD" api \
       /usr/local/bin/admin-bootstrap -if-pending --invites=5 --max-uses=20 --note="v1.0 launch"
     ```
   - Nginx（[modern-oj.conf](file:///home/awdec/myoj/infra/nginx/modern-oj.conf)）默认限制请求体 `256k`，仅对 `POST /api/v1/admin/problems/{id}/testsets` 开放 `66m` / `90s` 超时，并对公网屏蔽 `/metrics`（返回 `404`）。
3. **独立判题节点部署（[compose.prod.judge.yaml](file:///home/awdec/myoj/infra/compose.prod.judge.yaml)）**：
   - `judge-worker` 使用 `WORKER_DATABASE_URL`（`oj_worker`），对 `users`、`user_sessions`、`invitation_codes`、`audit_logs` 零权限；
   - `go-judge` 不映射任何宿主机端口，仅挂载 `judge_sandbox`（`internal: true`）并强制开启 `-no-fallback` 与 `-auth-token=${JUDGE_TOKEN}`；
   - 宿主机开启 cgroup v2（`memory`、`pids`）、`memorySwapLimitEnabled`、`seccomp` 与 `fixSymlinkEscape`，上线前运行 `make verify-sandbox` 与 `make verify-judge`。
4. **监控与联合灾备**：
   - 将 [alerts.yaml](file:///home/awdec/myoj/infra/monitoring/alerts.yaml) 加载至 Prometheus/Alertmanager，内网抓取 `API_METRICS_ADDR`（`127.0.0.1:9090`）与 `WORKER_METRICS_ADDR`（`127.0.0.1:9091`）；
   - 每日定时执行 [backup-all.sh](file:///home/awdec/myoj/scripts/backup-all.sh) 并将 `0600` 备份产物异地加密保存，重大变更前执行 `make backup-drill`。

---

## 3. 版本一致性标识

- Go 服务共享版本（[version.go](file:///home/awdec/myoj/internal/version/version.go)）：`1.0.0`
- Web 应用包版本（[package.json](file:///home/awdec/myoj/apps/web/package.json)）：`1.0.0`
- OpenAPI 契约版本（[openapi.yaml](file:///home/awdec/myoj/contracts/openapi.yaml)）：`1.0.0`
- Git 发布标签：`v1.0.0`
