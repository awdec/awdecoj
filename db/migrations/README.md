# 数据库迁移

使用 goose 管理版本化 SQL 迁移，文件命名：`00001_schema.sql`。

- `00001_schema.sql`：`problems`、`test_cases`、`submissions` 与索引。
- `00002_seed.sql`：8 道 Demo 题、12 个公开样例、44 个隐藏测试点（含性能数据）。
- `00003_fix_grid_case.sql`：修正一个网格隐藏样例的期望步数。
- `migrations.go`：通过 `embed` 将 SQL 编译进程序，`apps/api/cmd/migrate` 调用。
- `make migrate` 应用迁移；`make migrate-status` 查看状态；`make dev` 自动执行。

已应用的迁移不要修改；需要变更时新增迁移文件。
