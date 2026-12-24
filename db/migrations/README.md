# 数据库迁移

使用 goose 管理版本化 SQL 迁移，文件命名：`00001_schema.sql`。

- `00001_schema.sql`：`problems`、`test_cases`、`submissions` 与索引。
- `00002_seed.sql`：8 道 Demo 题、12 个公开样例、44 个隐藏测试点（含性能数据）。
- `00003_fix_grid_case.sql`：修正一个网格隐藏样例的期望步数。
- `00014_user_avatar.sql`：用户预设头像编号，0 为昵称首字，1–20 对应同编号的 WebP。
- `00015_judge_modes.sql`：提交绑定判题赛制 `judge_mode`（`icpc`/`ioi`）与 IOI 得分 `score`；ICPC 下 `passed_count` 与 `score` 允许为空。
- `00016_daily_check_ins.sql`：按用户与浏览器本地日期保存每日打卡、签结果及语录快照；同日主键保证重复与并发打卡幂等。
- `migrations.go`：通过 `embed` 将 SQL 编译进程序，`apps/api/cmd/migrate` 调用。
- `make migrate` 应用迁移；`make migrate-status` 查看状态；`make dev` 自动执行。

已应用的迁移不要修改；需要变更时新增迁移文件。
