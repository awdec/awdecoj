# Modern OJ — V0.4 发布验收报告与运行手册

> 发布日期：2026-11-26
> 版本基线：`0.4.0-g4`（G0–G4 全量签收）
> 实施规格：[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md)
> 详细记录：[v0_4_g1_g2_review.md](file:///home/awdec/myoj/report/2026-11-26/v0_4_g1_g2_review.md) · [v0_4_g3_g4_report.md](file:///home/awdec/myoj/report/2026-11-26/v0_4_g3_g4_report.md)

## 1. 里程碑完成总览（G0 – G4）

| 阶段 | 主题 | 状态 | 核心交付与验收结论 |
|---|---|---|---|
| **G0** | 对象存储抽象与版本化迁移 | **已完成** | `internal/objstore`（`file://` + S3/MinIO 双驱动）、`00007` 迁移与 `P1001`–`P1008` 56 点幂等归档 |
| **G1** | ZIP 测试包安全解析管线 | **已完成** | 拒绝 `..` 穿越/绝对路径/符号链接，限制 64 MiB 压缩 / 256 MiB 解压 / 400 文件，自动配对并归一化换行符 |
| **G2** | Judge Worker 本地 CAS 缓存 | **已完成** | `0700` 受限目录按 `testset_id + archive_sha256` 缓存、`singleflight` 并发去重、引用保护与 LRU 清理 |
| **G3** | 管理端题库 API 与标程验题 | **已完成** | `00008` 迁移、`DRAFT` 默认创建、不可变版本、严格 `PUBLIC` 隔离、`objstore` 样例优先读取、Worker + `go-judge` 标程验题与审计日志 |
| **G4** | 可视化出题工作台 `/admin/problems` | **已完成** | 权限守卫与导航入口、Markdown + KaTeX 双栏实时预览、ZIP 拖拽与脱敏清单检视、在线用例编辑、标程验题面板、Vitest 与 Playwright E2E |

> **边界回顾**：按 V0.4 锁定范围，Outbox + Redis Streams 分级队列、单条/整题重判、历次评测留痕与 `float_eps` 比较器归属 **V0.5（H0–H4）**；ICPC 比赛系统归属 **V1.1**（已预留 `CONTEST_ONLY` 可见性枚举）。

---

## 2. 核心数据模型与契约变更

1. **数据库迁移**：
   - `00007_problem_versions_and_testsets.sql`：`problems` 可见性状态机（`DRAFT` / `PUBLIC` / `CONTEST_ONLY` / `ARCHIVED`）与激活版本/测试集指针，`problem_versions`、`test_sets`、`test_case_manifests`，以及 `submissions` 绑定不可变版本列。
   - [00008_admin_tags_and_verifications.sql](file:///home/awdec/myoj/db/migrations/00008_admin_tags_and_verifications.sql)：`problem_tags`（含历史标签回填）与 `solution_verifications` 表，支持 `-- +goose Up/Down` 验证。
2. **管理端 OpenAPI 端点**（需 `problem_setter` 或 `admin` 角色，全部记录 `audit_logs`）：
   - `GET /api/v1/admin/problems`、`POST /api/v1/admin/problems`、`GET /api/v1/admin/problems/{id}`、`PUT /api/v1/admin/problems/{id}`
   - `POST /api/v1/admin/problems/{id}/publish`、`POST /api/v1/admin/problems/{id}/archive`
   - `POST /api/v1/admin/problems/{id}/testsets`、`POST /api/v1/admin/problems/{id}/activate-testset`
   - `POST /api/v1/admin/problems/{id}/verify-solution`、`GET /api/v1/admin/problems/{id}/verifications/{verificationId}`
   - `GET /api/v1/admin/tags`、`POST /api/v1/admin/tags`

---

## 3. 安全红线确认

- API 进程不编译、不运行任何用户或标程代码；标程验题任务写入 `solution_verifications` 后由独立 Judge Worker 经内网调用 `go-judge` 执行。
- 隐藏测试点输入输出不通过管理端测试集清单接口或公开接口返回给前端，前端只消费字节数、SHA-256 摘要与 `isSample = true` 的公开样例。
- `DRAFT`、`CONTEST_ONLY` 与 `ARCHIVED` 题目均被公开题库列表、详情查询、代码提交与样例自测严格过滤。

---

## 4. 验收命令与签收结论

- `make check`：OpenAPI 类型检查、`eslint .`、`prettier --check .`、`tsc --noEmit`、`go vet ./...`、`vitest run`（11 文件 42 用例）、`go test ./...`、`vite build` 与 4 个 Go 二进制编译全部通过。
- `go test -race ./...`：全部 Go 测试包竞态检测通过。
- `REQUIRE_DB_TESTS=1 ... go test -count=1 ./apps/api/internal/store/... ./internal/testset/... ./services/judge-worker/internal/store/...`：PostgreSQL 实库迁移上下滚与端到端事务测试通过。
- `make verify-judge`：双语言 16 组真实判题夹具输出 `ALL_VERDICTS_PASS`。
- `make test-e2e`：12 个 Playwright E2E 用例全部通过（含 G4 出题全流程）。
