# PostgreSQL + 私有对象存储联合备份恢复与迁移回滚手册（V1.0）

> 适用范围：Modern OJ V1.0（PostgreSQL 18 + S3/MinIO 或 `file://` 私有对象存储 + goose 迁移 `00001`–`00013`）
> 关联工具：[`scripts/backup-all.sh`](../../scripts/backup-all.sh) · [`scripts/restore-all.sh`](../../scripts/restore-all.sh) · [`scripts/backup-drill.sh`](../../scripts/backup-drill.sh) · [`apps/api/cmd/backup-tool`](../../apps/api/cmd/backup-tool/main.go)

## 1. 数据分类与 RPO / RTO 目标

- **PostgreSQL（权威状态库）**：保存用户、会话摘要、邀请码、审计日志、题目与不可变版本、测试集清单（`test_sets` / `test_case_manifests`）、提交、单测试点脱敏结果与历次评测记录（`judge_attempts`）。
- **私有对象存储（`s3` / `file`）**：保存全部 `READY` 状态测试集 ZIP 归档（`test_sets.storage_key`）及各测试点输入输出对象（`input_object_key` / `output_object_key`）。
- **Redis（瞬态加速层）**：保存固定窗口限流计数、SSE 状态广播与 Outbox 投递后的消费流；PostgreSQL 始终是判题认领与结果权威源，Redis 无需纳入冷备。
- **目标 RPO / RTO**：RPO ≤ 24 小时（每日定时执行 `backup-all.sh`，高频生产环境建议开启 PostgreSQL WAL 归档与 S3 版本控制将 RPO 收敛至 ≤ 15 分钟）；RTO ≤ 15 分钟。
- **保密要求**：备份目录包含**隐藏测试点明文归档**与用户密码哈希，`backup-all.sh` 强制 `umask 077`（文件权限 `0600`、目录 `0700`），严禁放入公开 Web 路径或代码仓库。

---

## 2. 执行全量联合备份（`scripts/backup-all.sh`）

```bash
# 使用高权限只读/备份连接串与对应对象存储配置执行联合冷备
BACKUP_DATABASE_URL="$MIGRATOR_DATABASE_URL" \
OBJSTORE_DRIVER=s3 \
OBJSTORE_S3_ENDPOINT="http://10.0.0.3:9000" \
OBJSTORE_S3_REGION="us-east-1" \
OBJSTORE_S3_BUCKET="modern-oj-private" \
OBJSTORE_S3_ACCESS_KEY_ID="$OBJSTORE_S3_ACCESS_KEY_ID" \
OBJSTORE_S3_SECRET_ACCESS_KEY="$OBJSTORE_S3_SECRET_ACCESS_KEY" \
  bash scripts/backup-all.sh /var/backups/modern-oj/20261126T160000Z
```

备份流程自动完成 4 步并输出 `BACKUP_ALL_OK`：
1. `pg_dump --format=custom --compress=9 --no-owner --no-privileges` 导出 `db/modern_oj.dump` 并通过 `pg_restore --list` 验证归档可读；
2. `backup-tool -mode=sync-objects` 采集 `goose_db_version` 与 13 张核心表行计数至 `db_snapshot_stats.json`，下载并逐一核验全部 `READY` 测试集归档与输入/输出对象的字节长度及 SHA-256，生成 `objects_manifest.json`；
3. 记录备份元数据 `metadata.json`；
4. 生成跨介质全文件摘要清单 `manifest.sha256`。

---

## 3. 空环境恢复与跨介质对账（`scripts/restore-all.sh`）

```bash
# 恢复至空白目标数据库与目标对象存储，若目标库非空需显式传入 --force-clean
RESTORE_DATABASE_URL="$MIGRATOR_DATABASE_URL" \
OBJSTORE_DRIVER=s3 \
OBJSTORE_S3_ENDPOINT="http://10.0.0.3:9000" \
OBJSTORE_S3_REGION="us-east-1" \
OBJSTORE_S3_BUCKET="modern-oj-private" \
OBJSTORE_S3_ACCESS_KEY_ID="$OBJSTORE_S3_ACCESS_KEY_ID" \
OBJSTORE_S3_SECRET_ACCESS_KEY="$OBJSTORE_S3_SECRET_ACCESS_KEY" \
  bash scripts/restore-all.sh /var/backups/modern-oj/20261126T160000Z
```

恢复流程包含强制一致性门禁（任一步失败均以非零退出码中止）：
1. 先执行 `sha256sum -c manifest.sha256` 校验备份包未被截断或篡改；
2. 检查目标库是否为空（防止误覆盖生产非空库）；
3. `pg_restore --exit-on-error` 还原数据库结构与数据，随后执行 `bash scripts/init-db-roles.sh` 重新对齐 `oj_migrator` / `oj_app` / `oj_worker` 最小权限授权；
4. `backup-tool -mode=restore-objects` 将测试集与用例对象写回目标对象存储并回读校验 SHA-256；
5. `backup-tool -mode=reconcile` 对照 `db_snapshot_stats.json` 校验 `goose_db_version`、13 张业务表行数，并遍历恢复库 `test_sets` / `test_case_manifests` 与目标对象存储做跨介质全量 SHA-256 对账，通过后输出 `RESTORE_ALL_OK`。

### 自动化灾备演练（`make backup-drill`）

每次大版本升级前执行一键演练（自动串联备份 → 新建空演练库恢复 → 销毁重建二次恢复 → 注入篡改字节负向拒绝验证）：

```bash
make backup-drill
# 预期末尾输出：PASS negative_tamper_rejected 与 BACKUP_DRILL_PASS
```

---

## 4. 迁移升级与故障回滚（Rollback）

### 4.1 标准发布升级顺序
1. 执行 `scripts/backup-all.sh` 留存升级前完整联合快照。
2. 首次部署或轮换数据库口令时，以管理员连接串执行 `ADMIN_DATABASE_URL=... bash scripts/init-db-roles.sh`。
3. 以 `MIGRATOR_DATABASE_URL` 运行迁移与测试集归档（`compose.prod.app.yaml` 中 `migrate` 服务会自动串联 `/usr/local/bin/migrate && /usr/local/bin/testset-archive`）。
4. 滚动更新 `judge-worker`（使用 `WORKER_DATABASE_URL`）与 `api`（使用 `APP_DATABASE_URL`）。
5. 核验 `/api/v1/healthz`（返回 `"version":"1.0.1"`）、`/api/v1/readyz`、内网 `/metrics` 与一次真实 `make verify-judge`。

### 4.2 回滚步骤
- **仅应用层异常（Schema 向后兼容）**：直接将 `api`、`judge-worker` 与 `web` 切回上一版本镜像并重启。
- **需回退数据库迁移或从冷备恢复**：
  1. 暂停 `api` 写流量并停止 `judge-worker`，避免继续产生新状态记录。
  2. `00004`–`00013` 全部包含幂等 `-- +goose Down` 定义（已通过 `v13 -> v3 -> v13` 实库回滚重放测试）；小幅回退可使用 `oj_migrator` 执行 goose Down。
  3. 涉及跨大版本破坏性故障时，在全新目标库执行 `scripts/restore-all.sh <发布前备份目录>` + `scripts/init-db-roles.sh`，待输出 `RESTORE_ALL_OK` 后切流恢复服务。
