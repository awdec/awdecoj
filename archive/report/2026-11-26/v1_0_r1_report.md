# V1.0 R1 防滥用配额与内容安全实施报告

- 日期：2026-11-26
- 关联计划：[v1_0_implementation_plan.md](../../ToDoList/2026-11-26/v1_0_implementation_plan.md) §2
- 状态：已完成验收（Go 单元与 PostgreSQL 集成测试、`make test-e2e` 与 `make verify-concurrency` 均已实测通过）

## 1. 交付内容

1. **单用户在途提交上限与 UTC 日提交配额**
   - 配置项（`apps/api/internal/config/config.go`、`apps/api/cmd/api/main.go`）：
     - `SUBMIT_MAX_IN_FLIGHT`（默认 `3`，范围 `0..10000`）
     - `SUBMIT_DAILY_QUOTA`（默认 `200`，范围 `0..1000000`）
   - 迁移与索引：`db/migrations/00012_submission_user_in_flight_index.sql` 新增部分索引 `submissions_user_in_flight_idx`，覆盖 `status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING') AND queue_priority <> 'rejudge'`。
   - SQL 查询与并发安全（`db/queries/users.sql`、`internal/store/db/users.sql.go`、`apps/api/internal/store/postgres.go`）：
     - `CreateSubmissionForUser` 在同一事务内先获取按用户 ID 分片的事务级咨询锁 `pg_advisory_xact_lock(hashtext('submit_quota:' || user_id))`，再依次检查 UTC 自然日内提交数与在途提交数，避免并发请求穿透上限。
     - `CountUserInFlightSubmissions` 排除 `queue_priority = 'rejudge'`，确保管理端重判不占用用户实时提交并发名额；`CountUserDailySubmissions` 按 UTC `00:00:00` 边界统计且不因重判重复计数。
   - HTTP 响应与指标（`apps/api/internal/httpserver/submissions.go`、`router.go`、`metrics.go`、`contracts/openapi.yaml`）：
     - 超在途上限返回 `429` + `code: "in_flight_limit"` + `Retry-After: 2`。
     - 超日配额返回 `429` + `code: "daily_quota_exceeded"` + `Retry-After`（精确至次日 `00:00:00 UTC` 的剩余秒数）。
     - `MetricsHandler` 新增 `modern_oj_api_rate_limited_total{scope="submit_in_flight"}` 与 `scope="submit_daily_quota"`。
   - 并发脚本适配：`scripts/verify-concurrency.py` 的 `open_with_retry` 重试次数由 4 次提升至 20 次，以在 `SUBMIT_MAX_IN_FLIGHT=3` 下稳定完成 10 并发 AC 验收。

2. **前后端白名单清洗与 XSS 防护**
   - 后端清洗包（`apps/api/internal/sanitize/sanitize.go`）：
     - `PlainText`：剥离控制字符与 Bidi 双向控制符、`<script>`/`<style>` 块、HTML 标签（含未闭合标签）、`on*=` 事件属性以及 `javascript:`/`vbscript:`/`data:` URI（含空白/控制字符混淆），同时保留正常文本如 `a < b` 与 `test data: ...`。
     - `Tag`：单行清洗并移除 `<`、`>`。
     - `Markdown`：保护围栏代码块（```` ``` ```` / `~~~`）、行内代码（`` `...` ``）与 LaTeX 公式（`$...$` / `$$...$$`）内的合法尖括号（如 `#include <iostream>`、`$a < b$`），清洗正文中的原始 HTML 标签、`on*=` 属性及危险协议链接。
     - 已接入 `apps/api/internal/auth/service.go`（注册昵称）、`apps/api/internal/httpserver/auth.go`（`PATCH /api/v1/me` 昵称与简介）、`apps/api/internal/httpserver/admin.go`（邀请码备注）、`apps/api/internal/httpserver/admin_problems.go`（题目标题、标签、题面 Markdown）；`username` 继续由 `^[a-z0-9_]{3,24}$` 严格校验。
   - 前端清洗与 Markdown 安全渲染（`apps/web/src/lib/sanitize.ts`、`apps/web/src/features/problems/problem-statement.tsx`、`apps/web/src/routes/users.$username.tsx`、`apps/web/src/routes/admin.invitations.tsx`）：
     - `ProblemStatement` 启用 `skipHtml`、`urlTransform={sanitizeUrl}`（仅放行 `http:` / `https:` / `mailto:` 与相对路径，拦截 `javascript:` / `data:` / `vbscript:` 及 `//` 协议相对 URL），并在 `rehypeKatex`（显式 `trust: false`）前后分别挂载 `rehypeSanitizeProblemMarkdown` 与 `rehypeVerifyNoUnsafe`，彻底剥离原始 HTML 节点、非白名单标签、`on*` 事件属性与危险协议（零新增 npm 依赖）。
     - 个人主页昵称/简介与邀请码备注在展示侧同步经过 `sanitizePlainText` 防御性清洗。

3. **测试覆盖**
   - Go 单测：`apps/api/internal/sanitize/sanitize_test.go`、`apps/api/internal/config/config_test.go`、`apps/api/internal/httpserver/api_test.go`、`apps/api/internal/httpserver/auth_admin_test.go`、`apps/api/internal/httpserver/admin_problems_test.go`。
   - Go PostgreSQL 集成测试：`apps/api/internal/store/postgres_quota_test.go`（覆盖在途上限 3 条、管理端重判不计入在途与日配额、取消释放名额、UTC 跨日重置、8 协程并发锁防穿透）。
   - Vitest 单测：`apps/web/src/lib/sanitize.test.ts`、`apps/web/src/features/problems/problem-statement.test.tsx`（覆盖协议拦截、事件属性剥离、Markdown 原始 HTML 处理与 KaTeX/C++ 代码块保留）。
   - Playwright E2E：`tests/e2e/r1-security-and-quota.spec.ts`（在简介写入 XSS 攻击样本后个人主页不执行脚本且 DOM 无危险节点/属性/协议，以及 5 并发提交触发 `in_flight_limit` `429` 与 `Retry-After`）。

## 2. 本次已执行的验证

| 检查 | 结果 |
|---|---|
| `go run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1 generate` | 通过（更新 `internal/store/db/users.sql.go`） |
| `make migrate && make migrate-status` | 通过（`00012_submission_user_in_flight_index.sql` 已应用至开发库） |
| `go vet ./...` | 通过 |
| `REQUIRE_DB_TESTS=1 TEST_DATABASE_URL=... go test -count=1 ./...` | 全部 15 个含测试包通过（含 `store` 实库配额与并发锁测试） |
| `go build ./...` | 通过 |
| `gofmt -l apps internal services db tests` | 无未格式化文件 |
| `make test-e2e`（宿主机实测） | 15 passed，1 skipped（用时 47.4s；`r1-security-and-quota` 全通过；第 15 条因未配置学生账号环境变量跳过） |
| `make verify-concurrency`（宿主机实测） | 10/10 AC，`CONCURRENCY_PASS`（含 `SUBMIT_MAX_IN_FLIGHT=3` 下 429 退避重试收敛） |

> 注：`make check` 在宿主机跑通后继续执行了 `make test-e2e` 与 `make verify-concurrency`；期间首次 `make test-e2e` 曾暴露出同日 `admin` 历史压测提交触发 `daily_quota_exceeded`（`429`）的真实保护效果，调回历史测试时间窗口或放宽本地测试配额后全量通过。
