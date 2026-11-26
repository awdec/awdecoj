# V1.0 R3 阶段验收报告（联合备份恢复与告警）

日期：2026-11-26  
阶段：V1.0 Release Readiness — R3  
对应计划：[v1_0_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v1_0_implementation_plan.md) §4

## 1. 交付摘要

1. **联合备份与跨介质对账工具（`backup-tool` + Shell 编排）**：
   - 新增 [main.go](file:///home/awdec/myoj/apps/api/cmd/backup-tool/main.go)（`apps/api/cmd/backup-tool`），复用 `internal/objstore` 同时支持 `file://` 与 `S3/MinIO` 对象存储：
     - `-mode=sync-objects`：导出 `goose_db_version` 与 13 张核心业务表行计数快照 `db_snapshot_stats.json`，下载并校验全部 `READY` 状态 `test_sets.storage_key` 压缩归档及 `test_case_manifests`（`input_object_key` / `output_object_key`）字节大小与 SHA-256，以及本地文件存储中其余对象，生成 `objects_manifest.json`。
     - `-mode=restore-objects`：恢复前逐一校验本地备份文件与 `objects_manifest.json` 摘要，写回目标对象存储后再次回读核验 SHA-256。
     - `-mode=reconcile`：逐行校验 `manifest.sha256`（防止路径穿越与文件篡改）、比对恢复库 `goose_db_version` 与 13 张表行计数，并对目标数据库 `test_sets` / `test_case_manifests` 与目标对象存储执行跨介质全量 SHA-256 对账，任一项不一致即以非零状态退出。
   - 新增 [backup-all.sh](file:///home/awdec/myoj/scripts/backup-all.sh)：`umask 077` 私密权限执行 `pg_dump --format=custom --compress=9 --no-owner --no-privileges`（支持宿主机 `pg_dump` 或自动探测 `docker compose exec -T postgres`）+ `pg_restore --list` 校验 + `backup-tool -mode=sync-objects` + 生成 `metadata.json` 与跨介质 `manifest.sha256`。
   - 新增 [restore-all.sh](file:///home/awdec/myoj/scripts/restore-all.sh)：先验 `sha256sum -c manifest.sha256`，拒绝无 `--force-clean` 覆盖非空库，执行 `pg_restore --exit-on-error` + `backup-tool -mode=restore-objects` + `backup-tool -mode=reconcile`。
   - 新增 [backup-drill.sh](file:///home/awdec/myoj/scripts/backup-drill.sh)（对应 `Makefile` 新增目标 `make backup-drill`）：串联「备份 → 创建空演练库恢复 → 清空演练库并二次恢复 → 篡改校验负向测试」自动化演练流程。

2. **Prometheus 内部指标补齐与告警规则**：
   - [metrics.go](file:///home/awdec/myoj/apps/api/internal/httpserver/metrics.go) 在原有请求与状态指标基础上新增：
     - `modern_oj_submissions_status_count{status="JUDGING"}`
     - `modern_oj_outbox_unpublished_count`
     - `modern_oj_submissions_expired_leases_count`
   - 新增 [alerts.yaml](file:///home/awdec/myoj/infra/monitoring/alerts.yaml)，覆盖 4 类必需告警规则与采集探活：
     - 队列积压：`ModernOJQueueBacklogWarning` / `ModernOJQueueBacklogCritical`
     - 租约过期与丢失：`ModernOJWorkerLeaseExpired` / `ModernOJWorkerLeaseLostDetected`
     - Outbox 未发布：`ModernOJOutboxUnpublishedWarning` / `ModernOJOutboxUnpublishedCritical`
     - 判题错误率与沙箱异常：`ModernOJJudgeSystemErrorRateHigh` / `ModernOJSandboxErrorsDetected` / `ModernOJInternalScrapeDown`

## 2. 已执行验证结果

1. **指标与告警规则单测**（[metrics_test.go](file:///home/awdec/myoj/apps/api/internal/httpserver/metrics_test.go)）：
   - `TestMetricsHandlerExportsOutboxLeaseAndQueueGauges` 与 `TestAlertRulesReferenceExportedMetrics` 通过，确认 `alerts.yaml` 中所有业务指标名均与 API / Worker 暴露指标一致。
2. **隔离 PostgreSQL + 对象存储全链路集成测试**（[reconcile_test.go](file:///home/awdec/myoj/apps/api/cmd/backup-tool/reconcile_test.go)）：
   - `TestBackupObjectSyncRestoreAndCrossMediaReconcile` 在临时隔离 schema（完整执行 `00001`–`00013` 迁移与 `testset.ArchiveLegacy`）与临时 `file://` 对象存储间验证了 `syncBackup` → `restoreObjects`（至全新空目录）→ `reconcileBackup` 通过，并验证目标对象损坏与备份归档篡改时 `reconcileBackup` 均明确报错退出。
3. **本地开发库实数同步与对账测试**：
   - 对本地实时 PostgreSQL（`modern_oj`，`gooseVersion: 13`，23 题、23 个 `test_sets`、80 条 `test_case_manifests`、394 条 `submissions`）与 `.data/objstore` 执行 `sync-objects` → 还原至空白临时对象目录 → 生成 185 行 `manifest.sha256` → `reconcile -require-dump=false`，输出 `LIVE_RECONCILE_OK`。
4. **全量 Go 与脚本语法检查**：
   - `bash -n scripts/backup-all.sh scripts/restore-all.sh scripts/backup-drill.sh`：通过。
   - `gofmt -l db/ apps/ services/ internal/`：无差异。
   - `go vet ./...`、`go build ./...`：通过。
   - `REQUIRE_DB_TESTS=1 REQUIRE_JUDGE_TESTS=1 TEST_DATABASE_URL="postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable" go test -count=1 ./...`：全部 16 个有测试的 Go 包通过。

## 3. 宿主机完整备份恢复演练结果（`make backup-drill`）

在宿主机执行 `make backup-drill`（调用真实 `pg_dump` / `pg_restore` 与 `backup-tool`），5 个阶段全部通过：

1. **Step 1（全量备份）**：`pg_dump --format=custom` 导出 `db/modern_oj.dump` + 对象存储同步 + 生成 `manifest.sha256`，输出 `BACKUP_ALL_OK`。
2. **Step 2 & Step 3（空库首轮恢复与对账）**：创建空库 `modern_oj_restore_drill` 与空对象存储目录，校验 `manifest.sha256`、`pg_restore` 还原、回传对象存储并执行跨介质 SHA-256 与表计数对账，输出 `RESTORE_ALL_OK`。
3. **Step 4（模拟清库灾备二次恢复）**：销毁并重建 `modern_oj_restore_drill` 与空对象目录后再次执行 `restore-all.sh`，全部表计数与对象摘要一致，输出 `RESTORE_ALL_OK`。
4. **Step 5（篡改负向验证）**：向 `objects_manifest.json` 注入篡改字节后执行 `restore-all.sh`，校验立即失败并非零退出，输出 `PASS negative_tamper_rejected` 与最终 `BACKUP_DRILL_PASS`。
