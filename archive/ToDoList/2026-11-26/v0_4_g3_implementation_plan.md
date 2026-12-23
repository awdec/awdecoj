# V0.4 G3 管理端题库 API 与标程验题实施计划

> 日期：2026-11-26
> 对应规格：`ToDoList/modern_oj_v0_3_to_v1_0_plan.md` §2.2–§2.3（G3）

## 验收标准

1. 所有 `/api/v1/admin/problems*` 与 `/api/v1/admin/tags*` 端点均受 `RequireRole("problem_setter", "admin")` 保护；普通 `user` 全部返回 `403`，未登录返回 `401`；原有 `/admin/invitations*` 与 `/admin/users*` 仍仅限 `admin`。
2. 题目草稿创建（`POST /api/v1/admin/problems`）默认 `visibility = 'DRAFT'`、`published = FALSE`，同步写入 `problem_versions` v1 并设置 `active_version_id`；`PUT /api/v1/admin/problems/{id}` 在事务内生成新不可变版本并更新 `active_version_id`。
3. 可见性严格隔离：只有 `PUBLIC` 且 `published = TRUE` 的题目会出现在普通用户题库列表、题目详情、样例自测与提交接口；`DRAFT`、`CONTEST_ONLY`、`ARCHIVED` 对普通用户一律不可见（404）。
4. 发布（`POST /api/v1/admin/problems/{id}/publish`）前校验存在 `READY` 且非空的 `active_testset_id` 与 `active_version_id`；归档（`POST /api/v1/admin/problems/{id}/archive`）将题目切为 `ARCHIVED` 并下线。
5. `POST /api/v1/admin/problems/{id}/testsets` 支持安全 ZIP 上传（复用 G1 `ImportZIP`）与结构化手工用例打包（复用 `BuildArchive` + 私有 `objstore`），支持设置/更新公开样例标记 `is_sample`；`POST /api/v1/admin/problems/{id}/activate-testset` 仅允许激活属于本题且状态为 `READY` 的测试集。
6. 公开 `GetProblem` 与 `ListProblems` 的样例内容/数量优先读取 `active_testset_id` 对应的 `test_case_manifests`（`is_sample = TRUE`）+ `objstore`（旧题无缝兼容 `test_cases`），保证后台零 SQL 新建题目并导入测试集后，普通做题页与样例自测开箱可用，且隐藏测试点绝不泄露到公开或管理列表响应。
7. 标程验题（`POST /api/v1/admin/problems/{id}/verify-solution` + `GET /api/v1/admin/problems/{id}/verifications/{verificationId}`）通过 `solution_verifications` 表交由 Judge Worker 在 `go-judge` 沙箱执行目标 `READY` 测试集（API 进程仍不执行代码、不直连沙箱），返回总体 verdict、通过数、最大耗时/内存水位与脱敏逐点明细。
8. 标签管理（`GET/POST /api/v1/admin/tags`）持久化至 `problem_tags`；所有管理写操作写入 `audit_logs`。
9. `contracts/openapi.yaml`、`sqlc generate`、Go 单元测试、OpenAPI 契约测试与 PostgreSQL 集成测试全部通过。

## 实施步骤

1. 新增 `db/migrations/00008_admin_tags_and_verifications.sql`（含 `problem_tags`、`solution_verifications` 及回滚）。
2. 新增/更新 `db/queries/admin_problems.sql`、`problems.sql`、`judge.sql`，运行 `sqlc generate`。
3. 更新 `contracts/openapi.yaml` 并同步 `apps/web/src/lib/api-contract.gen.ts`。
4. 扩展 `apps/api/internal/store`（接入 `objstore.Store` 读取激活样例及导入/发布/归档/版本保存/验题任务）与 `apps/api/internal/httpserver`（路由、RBAC、handler、审计）。
5. 扩展 `services/judge-worker` 认领与执行 `solution_verifications`（使用 CAS 缓存与 `go-judge`）。
6. 编写单测、OpenAPI 契约测试与 PostgreSQL 集成测试，执行 `go vet`/`go test`/`go build` 与实库测试。
