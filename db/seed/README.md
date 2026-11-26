# 种子数据

Demo 的 8 道题与 56 个测试点由 goose 迁移 `db/migrations/00002_seed.sql` 写入。

- 12 个 `is_sample = TRUE` 的公开样例会通过 `GET /api/v1/problems/:slug` 返回。
- 44 个隐藏测试点只存在于服务端 PostgreSQL 与私有对象存储，绝不进入公开 API 或前端。
- 性能场景由 SQL 的 `generate_series` 生成，覆盖数组求和、回文、区间和、排序去重、LIS 与网格 BFS。

V0.4 G0 起，`00007_problem_versions_and_testsets.sql` 为 8 道题建立初始题目版本、测试集和 56 条对象清单。`make migrate` 会调用 `testset-archive`，将测试点规范化后写入 `.data/objstore`（或配置的私有 S3 bucket），生成确定性 ZIP 并把测试集标记为 `READY`。本地对象目录已被 `.gitignore` 排除。

V0.4 G2 起，Worker 按提交绑定的测试集从私有对象存储下载 ZIP，并通过本地 CAS 读取逐点内容；`test_cases` 仅保留为种子来源与公开样例查询兼容层，不再作为正式判题的数据源。
