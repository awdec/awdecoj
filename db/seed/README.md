# 种子数据

Demo 的 8 道题与 56 个测试点由 goose 迁移 `db/migrations/00002_seed.sql` 写入。

- 12 个 `is_sample = TRUE` 的公开样例会通过 `GET /api/v1/problems/:slug` 返回。
- 44 个隐藏测试点只存在于 PostgreSQL，绝不进入公开 API 或前端。
- 性能场景由 SQL 的 `generate_series` 生成，覆盖数组求和、回文、区间和、排序去重、LIS 与网格 BFS。

后续迁移到私有对象存储时，保留测试点元数据与对象键即可；V0.1 使用数据库文本字段。
