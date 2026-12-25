# 腾讯云轻量双机 V1.2.2 同步部署验收记录

- **日期**：2026-12-25
- **范围**：腾讯云轻量双机 `oj-app` / `oj-judge`（备案期临时 HTTPS `8443` 入口）
- **版本**：`v1.2.2`（提交 `e96f5d2fb53ec856af13d89e94d57a0415f19351`，升级前基线 `v1.1.0` / `c6b3635c28225e864f33c4967ebc79d698ab198f`）
- **未改动范围**：未修改 `infra/compose.prod.{app,judge}.yaml`、`infra/judge`、`infra/nginx/modern-oj.conf` 与临时 `8443` 配置；未重启 `postgres`、`redis`、`go-judge`（`myoj-rootfs` 继续复用 `c0201f07e6f3`）。

## 1. 构建与校验传输

- 本机从纯净 `git archive v1.2.2` 构建 `linux/amd64` 镜像（含 `time/tzdata` 内嵌校验、`contract:check`、资源预压缩 `*.gz` 与 `favicon.svg` `0644` 自检）。
- 因直传完整 59 MB 镜像包链路较慢，改为生成经 SHA-256 清单校验的精简升级包（总计 12 MB：`api-bins.tar.xz` 7.1 MB、`web-diff.tar.xz` 810 KB、`worker-bin.tar.xz` 3.4 MB，经 `rsync --partial --append-verify` 分发）：
  - `oj-app`：5 个 API 二进制（`api`、`migrate`、`backup-tool`、`testset-archive`、`admin-bootstrap`）及重建后的全部 **215 个 Web 静态文件** 均通过逐文件 SHA-256 校验（`WEB_TREE_SHA256_OK files=215`，`favicon.svg` `0644`），生成 `myoj-api:e96f5d2fb53e` 与 `myoj-web:e96f5d2fb53e` 并落盘至 `/opt/myoj/releases/e96f5d2fb53e-app`（`APP_STAGE_OK`）。
  - `oj-judge`：`judge-worker` 二进制通过 SHA-256 校验，生成 `myoj-worker:e96f5d2fb53e` 并落盘至 `/opt/myoj/releases/e96f5d2fb53e-judge`（`JUDGE_STAGE_OK`）。

## 2. 数据库快照与迁移

- 升级前 Goose 版本：`15`；停止 `web` 并确认无在途判题/样例/验题/重判任务后，生成并校验 PostgreSQL 快照：`/var/backups/modern-oj/pre-v122.PH5YDn2m.dump`（`pg_restore -l` 通过）。
- 执行 `migrate` 应用 `00016_daily_check_ins.sql`（71.62ms），Goose 版本升至 **`16`**。
- 最小权限核验：`oj_app` 对 `public.daily_check_ins` 权限为 `SELECT=t, INSERT=t, UPDATE=f, DELETE=f`（`MIGRATION_16_OK`）。

## 3. 切换、运维更新与验收

- **服务切换**：
  - `oj-app` 重建 `api`（`myoj-api:e96f5d2fb53e`）：内部 `readyz` `database=up`、`healthz` `version=1.2.2`（`API_UPGRADE_OK`）。
  - `oj-judge` 重建 `judge-worker`（`myoj-worker:e96f5d2fb53e`）：`WORKER_UPGRADE_OK`、`ROOTFS_OK`、`JUDGE_CHECK_OK`（`go-judge` 保持运行未重启）。
  - `oj-app` 按临时 `8443` 模式重建 `web`（`myoj-web:e96f5d2fb53e`）：`nginx -t` 通过，`healthz`/`readyz` `200`、`/metrics` `404`、无 HSTS、带端口 CSRF 校验通过（`WEB_TEMP_OK`）。
  - 静态资源：`favicon.svg`（`image/svg+xml`）与 `avatars/{1..20}.webp`（`image/webp`）全部通过（`ASSETS_OK`）。
- **每日备份更新与健康巡检**：
  - 使用 `ops.sh --install-backup` 将 `/usr/local/sbin/myoj-backup.sh` 切换至 `/opt/myoj/releases/e96f5d2fb53e-app`（覆盖新版 `backup-tool` 中的 `daily_check_ins` 表统计，`BACKUP_TIMER_OK`，`enabled` / `active`）。
  - `ops.sh --check-health` 通过（`MONITOR_PAIR_OK`）：
    - `oj-app OK disk=20% pending=0 expired=0 outbox=0`
    - `oj-judge OK disk=21% profile=myoj-go-judge se=0 sandbox_errors=0`
- **公网 `8443` 只读冒烟（`PUBLIC_8443_VERIFY_OK`）**：
  - `/api/v1/healthz` → `{"status":"ok","service":"modern-oj-api","version":"1.2.2",...}`
  - `/api/v1/readyz` → `{"database":"up","status":"ok"}`
  - `/metrics` → `404`；响应无 `Strict-Transport-Security` 头
  - `/favicon.svg` → `200 image/svg+xml`
  - `/changelog` → `200`
  - 本次未向生产库写入任何测试账号或测试提交。

## 4. 说明

- 因本次已应用迁移 `00016`（数据库版本 `16`），严禁自动降级数据库；如后续发现业务异常，应保留现场与 `/var/backups/modern-oj/pre-v122.PH5YDn2m.dump` 快照，按前向修复或人工评估恢复方案处理。
- 域名与 ICP 备案通过后仍需按[原部署报告第 6 节](../2026-12-23/lighthouse_judge_sandbox_and_deploy_report.md)切回正式 `80`/`443` 并收回临时 `8443` 规则。
- 因当前非交互终端缺少 GitHub HTTPS 凭据，`develop`、`main` 与 `v1.2.2` 标签仍待在交互终端执行 `git push`。
