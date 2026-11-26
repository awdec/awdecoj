# PostgreSQL 备份恢复与数据库迁移回滚手册（V0.2）

> 适用范围：Modern OJ V0.2（PostgreSQL 18 + goose 迁移）
> 数据分类：PostgreSQL 是唯一权威持久数据源（含题目、隐藏测试点、提交记录与测试点明细）；Redis 仅保存瞬态限流计数与 SSE 广播，无需持久化备份。

## 1. 备份策略（RPO / RTO 目标）

- **目标 RPO**：≤ 24 小时（每日定时逻辑全备；生产高频场景建议配合 WAL 归档缩短至 ≤ 15 分钟）。
- **目标 RTO**：≤ 15 分钟。
- **保密要求**：备份产物包含**隐藏测试点明文**，必须加密存储于受限目录或私有对象存储桶（权限 `0600`），严禁放入公开 Web 目录或代码仓库。

## 2. 执行逻辑全量备份

```bash
BACKUP_DIR="/var/backups/modern-oj"
install -d -m 0700 "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/modern_oj_${STAMP}.dump"

pg_dump \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --dbname="$DATABASE_URL" \
  --file="$OUT_FILE"

chmod 0600 "$OUT_FILE"
pg_restore --list "$OUT_FILE" >/dev/null
```

## 3. 灾难恢复演练步骤（Restore Drill）

每次大版本发布前在独立演练库验证备份可恢复性：

```bash
# 1. 创建空白演练库
psql "$ADMIN_DATABASE_URL" -c "DROP DATABASE IF EXISTS modern_oj_restore_drill;"
psql "$ADMIN_DATABASE_URL" -c "CREATE DATABASE modern_oj_restore_drill OWNER oj;"

# 2. 恢复自定义格式备份
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname="$DRILL_DATABASE_URL" \
  "$OUT_FILE"

# 3. 核验 goose 版本、题目数与测试点数
DATABASE_URL="$DRILL_DATABASE_URL" go run ./apps/api/cmd/migrate -status
psql "$DRILL_DATABASE_URL" -c "SELECT count(*) AS problems FROM problems; SELECT count(*) AS test_cases FROM test_cases;"

# 4. 清理演练库
psql "$ADMIN_DATABASE_URL" -c "DROP DATABASE modern_oj_restore_drill;"
```

## 4. 迁移升级与故障回滚（Rollback）

### 4.1 发布顺序
1. 先执行上述第 2 节 `pg_dump` 留存发布前快照。
2. 运行迁移容器或命令：`go run ./apps/api/cmd/migrate`。
3. 滚动更新 `judge-worker` 与 `api` 实例。
4. 验证 `/api/v1/healthz`、`/api/v1/readyz` 与一次真实 `make verify-judge`。

### 4.2 回滚步骤
- **仅应用层异常（Schema 兼容）**：直接将 `api` / `judge-worker` 切回上一版本镜像并重启，无需回退数据库。
- **迁移本身需回退**：
  1. 先暂停 `api` 写流量与 `judge-worker` 消费，防止写入新版本约束状态。
  2. V0.2 新增迁移（`00004_v0_2_judging_and_history.sql`、`00005_sample_runs.sql`）均已编写幂等 `-- +goose Down` 块（自动将 `OLE` 归并回 `WA`、将 `COMPILING`/`RUNNING` 归并回 `JUDGING` 并移除新增表/列）。
  3. 使用 goose 回退至目标版本（例如 V0.1 的版本 `3`），或从发布前快照执行 `pg_restore`。
  4. 启动上一版本 `api` 与 `judge-worker`，核验 `/api/v1/readyz` 返回 `200`。
