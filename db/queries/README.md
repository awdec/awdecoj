# sqlc 查询

查询源文件在本目录，生成代码位于 `internal/store/db/`。

```bash
sqlc generate
```

- `problems.sql`：题库分页/筛选、详情、公开样例、测试点计数。
- `submissions.sql`：创建提交、按会话读取提交。
- `judge.sql`：Worker 原子认领、租约续期、测试点读取、verdict 写回与重试耗尽。

所有查询参数化；不要手改生成代码。修改查询后提交新的生成结果。
