# V0.4 G3–G4 实施与验证报告

- 日期：2026-11-26
- 关联规划：[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md)
- 实施计划：
  - [v0_4_g3_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v0_4_g3_implementation_plan.md)
  - [v0_4_g4_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v0_4_g4_implementation_plan.md)

## 1. G3 交付物汇总（管理端题库 API 与标程验题）

1. **数据库迁移与 sqlc 查询**
   - 新增 [00008_admin_tags_and_verifications.sql](file:///home/awdec/myoj/db/migrations/00008_admin_tags_and_verifications.sql)（含 `-- +goose Down`）：建立 `problem_tags`（并从既有 `problems.tags` 回填）与 `solution_verifications` 表及索引。
   - 新增 [admin_problems.sql](file:///home/awdec/myoj/db/queries/admin_problems.sql)，更新 [problems.sql](file:///home/awdec/myoj/db/queries/problems.sql)（`ListProblems` 在存在 `active_testset_id` 时从 `test_case_manifests` 统计样例数、`GetPublishedProblemBySlug` 读取 `problem_versions`、新增 `ListActiveSampleManifests`）与 [judge.sql](file:///home/awdec/myoj/db/queries/judge.sql)（`ClaimSubmission` 读取 `problem_versions` 限额，新增 `ClaimSolutionVerification`、`ExtendSolutionVerificationLease`、`FinishSolutionVerification`）。
   - 重新生成 `internal/store/db/{admin_problems,problems,judge}.sql.go`。

2. **OpenAPI 契约与类型生成**
   - 更新 [openapi.yaml](file:///home/awdec/myoj/contracts/openapi.yaml)（`version: "0.4.0-g3"`，新增 10 条管理端题目/测试集/验题/标签接口及对应 schema）与 [api-contract.gen.ts](file:///home/awdec/myoj/apps/web/src/lib/api-contract.gen.ts)。

3. **API 与对象存储样例读取**
   - [zip_import.go](file:///home/awdec/myoj/internal/testset/zip_import.go) 抽取 `importArchive` 并新增 `ImportCases`。
   - [types.go](file:///home/awdec/myoj/apps/api/internal/store/types.go)、[postgres.go](file:///home/awdec/myoj/apps/api/internal/store/postgres.go)、[admin_problems.go](file:///home/awdec/myoj/apps/api/internal/store/admin_problems.go) 与 [main.go](file:///home/awdec/myoj/apps/api/cmd/api/main.go) 接入 `objstore`，实现：
     - 新题默认 `DRAFT`，不可变 `problem_versions` 版本化；
     - 公开题库严格限定 `visibility = 'PUBLIC' AND published = TRUE`；
     - `loadPublicSamples` 优先从对象存储读取 `READY` 状态激活测试集的公开样例，仅在无 `READY` 激活测试集时回退 `test_cases`；
     - 完整事务性 CRUD、ZIP/在线测试点导入、脱敏 manifest 查询（不泄露隐藏测试点 I/O）、测试集激活与 `is_sample` 管理、标签管理与 `audit_logs` 记录。
   - [router.go](file:///home/awdec/myoj/apps/api/internal/httpserver/router.go) 与 [admin_problems.go](file:///home/awdec/myoj/apps/api/internal/httpserver/admin_problems.go) 配置 `RequireRole(RoleProblemSetter, RoleAdmin)` 鉴权与 `/testsets` 60 秒上传超时。
   - 更新内存替身 [store_fake_ext_test.go](file:///home/awdec/myoj/apps/api/internal/httpserver/store_fake_ext_test.go) 与 [memory.go](file:///home/awdec/myoj/apps/api/internal/store/storetest/memory.go)。

4. **Judge Worker 标程验题流水线**
   - [store.go](file:///home/awdec/myoj/services/judge-worker/internal/store/store.go) 与 [main.go](file:///home/awdec/myoj/services/judge-worker/cmd/worker/main.go) 新增 `ClaimSolutionVerification`、`ExtendSolutionVerificationLease`、`FinishSolutionVerification`、`processSolutionVerification` 与统一 `extendLeaseLoop`，由 Judge Worker 经 `go-judge` 真实执行标程验题（API 进程不接触代码编译/运行或 `go-judge`）。

5. **Go 单测、契约测试与 PostgreSQL 集成测试**
   - 新增 [admin_problems_test.go](file:///home/awdec/myoj/apps/api/internal/httpserver/admin_problems_test.go)（`TestAdminProblemsRBAC`、`TestAdminProblemLifecycleVisibilityIsolationAndAudit`）；
   - 新增 [postgres_admin_problems_test.go](file:///home/awdec/myoj/apps/api/internal/store/postgres_admin_problems_test.go)（`TestPostgresAdminProblemLifecycleAndObjectStoreSamples`，覆盖 `00008` 上/回滚迁移）；
   - 新增 Worker 测试 [main_test.go](file:///home/awdec/myoj/services/judge-worker/cmd/worker/main_test.go)（`TestProcessSolutionVerificationRecordsResultsAndGuardsLease`）与 [store_test.go](file:///home/awdec/myoj/services/judge-worker/internal/store/store_test.go)（`TestClaimAndFinishSolutionVerification`）。

## 2. G4 交付物汇总（出题工作台 `/admin/problems`）

1. **权限门禁与导航**
   - [use-auth.ts](file:///home/awdec/myoj/apps/web/src/features/auth/use-auth.ts) 与 [auth-context.tsx](file:///home/awdec/myoj/apps/web/src/features/auth/auth-context.tsx) 新增 `canManageProblems`。
   - [site-header.tsx](file:///home/awdec/myoj/apps/web/src/components/site-header.tsx) 接入“出题后台”导航入口。

2. **前端工作台模块与路由**
   - 新增 `apps/web/src/features/admin-problems/`：
     - [types.ts](file:///home/awdec/myoj/apps/web/src/features/admin-problems/types.ts)、[api.ts](file:///home/awdec/myoj/apps/web/src/features/admin-problems/api.ts)、[api.test.ts](file:///home/awdec/myoj/apps/web/src/features/admin-problems/api.test.ts)
     - [visibility-badge.tsx](file:///home/awdec/myoj/apps/web/src/features/admin-problems/visibility-badge.tsx)、[tag-selector.tsx](file:///home/awdec/myoj/apps/web/src/features/admin-problems/tag-selector.tsx)
     - [statement-editor.tsx](file:///home/awdec/myoj/apps/web/src/features/admin-problems/statement-editor.tsx)（Markdown + KaTeX 双栏实时预览，仅管理端加载）
     - [testset-manager.tsx](file:///home/awdec/myoj/apps/web/src/features/admin-problems/testset-manager.tsx)（ZIP 拖拽上传、脱敏测试点清单、在线样例编辑、测试集激活）
     - [solution-verifier.tsx](file:///home/awdec/myoj/apps/web/src/features/admin-problems/solution-verifier.tsx)（标程一键验题与结果轮询）
   - 新增路由：
     - [admin.problems.index.tsx](file:///home/awdec/myoj/apps/web/src/routes/admin.problems.index.tsx)
     - [admin.problems.new.tsx](file:///home/awdec/myoj/apps/web/src/routes/admin.problems.new.tsx)
     - [admin.problems.$id.tsx](file:///home/awdec/myoj/apps/web/src/routes/admin.problems.$id.tsx)
   - 新增端到端测试 [g4-admin-problems.spec.ts](file:///home/awdec/myoj/tests/e2e/g4-admin-problems.spec.ts)。
   - 同步更新 [version.go](file:///home/awdec/myoj/internal/version/version.go)（`"0.4.0-g4"`）、[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md)、[AGENTS.md](file:///home/awdec/myoj/AGENTS.md) 与 [README.md](file:///home/awdec/myoj/README.md)。

## 3. 本次会话实测验证结果

最后一次修改后，在沙箱外执行以下完整 Go / sqlc / PostgreSQL 验证链路：

```bash
go run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1 generate \
  && go vet ./... \
  && go test -count=1 ./... \
  && REQUIRE_DB_TESTS=1 TEST_DATABASE_URL="postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable" go test -count=1 ./apps/api/internal/store/... ./internal/testset/... ./services/judge-worker/internal/store/... \
  && go build ./...
```

- **退出码**：`0`（全部通过）
- **通过的测试包**：
  - `apps/api/internal/auth`（1.085s）
  - `apps/api/internal/config`（0.009s）
  - `apps/api/internal/httpserver`（2.287s，包含 `TestRouterAndResponsesMatchOpenAPIContract` 与 G3 RBAC/生命周期集成单测）
  - `apps/api/internal/ratelimit`（0.005s）
  - `apps/api/internal/session`（0.005s）
  - `apps/api/internal/store`（单测 0.006s；`REQUIRE_DB_TESTS=1` 数据库集成测试 3.956s）
  - `internal/objstore`（0.016s）
  - `internal/redisclient`（0.006s）、`internal/redisclient/cmd/devredis`（0.005s）
  - `internal/testset`（单测 0.006s；`REQUIRE_DB_TESTS=1` 数据库集成测试 2.319s）
  - `services/judge-worker/cmd/worker`（2.006s）
  - `services/judge-worker/internal/{config,judge,runner,store,testsetcache}`（其中 `store` 在 `REQUIRE_DB_TESTS=1` 下 3.583s）
  - `tests`（0.006s）

## 4. 宿主机全栈门禁与端到端实测结果

在宿主机原生环境完成 ESLint（`react-hooks/set-state-in-effect`）、Prettier 排版与 E2E 稳健性修复后，全量验证均已通过：

1. **`go test -race ./...`**：全部 Go 测试包通过（竞态检测无告警）。
2. **`make verify-judge`**：C++20 与 Python 3 双语言全部 16 组边界判题夹具通过，输出 `ALL_VERDICTS_PASS`。
3. **`pnpm --dir apps/web format && make check`**：
   - `node scripts/sync-openapi-types.mjs --check` 通过；
   - `eslint .` 与 `prettier --check .` 通过；
   - `tsc --noEmit` 与 `go vet ./...` 通过；
   - `vitest run`：11 个测试文件、42 个用例全部通过（含 `admin-problems/api.test.ts` 4 个用例）；
   - `go test ./...` 全部通过；
   - `vite build`（含重新生成 `apps/web/src/routeTree.gen.ts`）与 4 个 Go 二进制（`api`、`judge-worker`、`admin-bootstrap`、`testset-archive`）构建通过。
4. **`make test-e2e`**：全部 **12 个 Playwright E2E 用例通过（32.9s）**，其中 [g4-admin-problems.spec.ts](file:///home/awdec/myoj/tests/e2e/g4-admin-problems.spec.ts)（6.5s）端到端验证了：管理员登录进入 `/admin/problems`、新建草稿、KaTeX 公式实时渲染、在线写入公开样例与隐藏测试点、激活测试集、调用 Worker + `go-judge` 标程验题返回 `通过 2/2`、公开发布后验证公开题面展示样例且不泄露隐藏输入 `SECRET_E2E_CASE`、未登录访问 `/admin/problems` 重定向至 `/login`，以及归档下线后公开详情页返回 `题目不存在`。

> 同步发布的阶段验收手册：[RELEASE_V0_4.md](file:///home/awdec/myoj/docs/RELEASE_V0_4.md)。
