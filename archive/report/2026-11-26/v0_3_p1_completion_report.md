# V0.3 剩余 P1 交付与 V0.4 前置收口报告

> 日期：2026-11-26
> 对应计划：[`archive/ToDoList/2026-11-26/v0_3_p1_completion_plan.md`](../../ToDoList/2026-11-26/v0_3_p1_completion_plan.md)

## 1. 完成项汇总

### 后端与安全加固
1. **会话滑动续期与期限统一**（[`session.go`](../../../apps/api/internal/session/session.go)、[`service.go`](../../../apps/api/internal/auth/service.go)、[`auth_middleware.go`](../../../apps/api/internal/httpserver/auth_middleware.go)、[`users.sql`](../../../db/queries/users.sql)）：Cookie `MaxAge` 与服务端会话寿命均统一为 30 天；剩余寿命低于 15 天时自动调用 `ExtendSession` 并同步刷新浏览器 Cookie。
2. **邀请码大写规范化**（[`service.go`](../../../apps/api/internal/auth/service.go)）：注册时对 `inviteCode` 执行 `strings.ToUpper(strings.TrimSpace(...))`。
3. **CSRF 与公开幂等登出**（[`router.go`](../../../apps/api/internal/httpserver/router.go)、[`auth.go`](../../../apps/api/internal/httpserver/auth.go)）：`CSRFProtect` 覆盖 `/auth/register`、`/auth/login`、`/auth/logout`；`/auth/logout` 设为公开幂等端点（失效或无 Cookie 亦清理 Cookie 并返回 204）。
4. **防账号与状态枚举**（[`service.go`](../../../apps/api/internal/auth/service.go)）：`Login` 对不存在用户名执行哑元 Argon2 校验拉平耗时；对存在账号先校验口令再检查 `DISABLED` / `PENDING_BOOTSTRAP` 状态。
5. **个人主页安全与审计完善**（[`auth.go`](../../../apps/api/internal/httpserver/auth.go)）：`handleGetUserProfile` 对用户名小写归一化且隐藏非 `ACTIVE` 账号（404）；`recordAudit` 失败输出 `Warn` 日志并补齐登录/注册失败审计。
6. **幂等引导与 `make dev` 集成**（[`admin-bootstrap/main.go`](../../../apps/api/cmd/admin-bootstrap/main.go)、[`dev.sh`](../../../scripts/dev.sh)、[`Makefile`](../../../Makefile)）：支持 `OJ_ADMIN_PASSWORD` 环境变量与 `-if-pending` 幂等开关，避免 CLI 参数泄露口令及重复生成开发码。
7. **管理员提交视角**（[`submissions.sql`](../../../db/queries/submissions.sql)、[`submissions.go`](../../../apps/api/internal/httpserver/submissions.go)、[`events.go`](../../../apps/api/internal/httpserver/events.go)）：`GET /api/v1/submissions?scope=all`（非管理员返回 403）、`GET /api/v1/submissions/{id}` 与 `/events` 允许管理员查阅全站提交。
8. **版本与契约统一**：[`version.go`](../../../internal/version/version.go)、[`openapi.yaml`](../../../contracts/openapi.yaml) 统一为 `0.3.0`。
9. **验收脚本适配实名限流**：[`verify-judge.py`](../../../scripts/verify-judge.py) 与 [`verify-concurrency.py`](../../../scripts/verify-concurrency.py) 对 `429` 按 `Retry-After` 等待重试，避免同一 `user_id` 的跨会话共享额度被误判为旧匿名会话独立额度。

### 前端与 E2E
1. **用户隔离草稿键**（[`draft.ts`](../../../apps/web/src/features/editor/draft.ts)、[`draft.test.ts`](../../../apps/web/src/features/editor/draft.test.ts)、[`problems.$slug.tsx`](../../../apps/web/src/routes/problems.$slug.tsx)）：升级为 `modern-oj:draft:v3:${userId}:${slug}:${language}`。
2. **个人主页热力图与自助设置**（[`activity-heatmap.tsx`](../../../apps/web/src/features/auth/activity-heatmap.tsx)、[`account-settings-card.tsx`](../../../apps/web/src/features/auth/account-settings-card.tsx)、[`users.$username.tsx`](../../../apps/web/src/routes/users.$username.tsx)、[`auth.ts`](../../../apps/web/src/lib/auth.ts)）：补齐 365 天提交热力图，以及本人主页的资料修改、改密和吊销其他设备会话面板。
3. **管理员提交视角与文案清理**（[`submissions/api.ts`](../../../apps/web/src/features/submissions/api.ts)、[`submissions.index.tsx`](../../../apps/web/src/routes/submissions.index.tsx) 等）：管理员可切换“仅看自己 / 全部提交”，清理界面残留的“匿名会话”过时提示。
4. **路由安全与 E2E 同步**（[`__root.tsx`](../../../apps/web/src/routes/__root.tsx)、[`login.tsx`](../../../apps/web/src/routes/login.tsx)、[`d4-journey.spec.ts`](../../../tests/e2e/d4-journey.spec.ts)、[`f0-auth.spec.ts`](../../../tests/e2e/f0-auth.spec.ts)）：精确匹配公开路由边界、校站内 `redirect` 防止开放重定向，并补齐邀请码注册与个人资料操作 E2E 用例。

## 2. 验证结果与阶段结论

- **全量验证已全部通过（2026-11-26）**：
  - `make format && make check`：OpenAPI 类型无漂移、`eslint` 0 错误、`prettier --check` 全部通过、`tsc --noEmit` 通过、`go vet ./...` 通过、`vitest` 10 文件 38 用例全部通过、`go test ./...` 通过、`vite build` 与 Go 二进制构建通过；
  - `make test-db`（`CGO_ENABLED=1 REQUIRE_DB_TESTS=1 go test -race`）：`apps/api/internal/store`（3.421s）与 `services/judge-worker/internal/store`（2.977s）全部通过；
  - `TestAllSeedProblemsPassCpp20AndPython3InGoJudge`（8 题 × C++20/Python 3 共 16 组沙箱实判）全部通过；
  - `RUN_V02_FULL_VERIFY=1 go test -count=1 -v ./tests/...`：全链路通过（`v6 -> v3 -> v6` 迁移回滚、`admin-bootstrap`、`verify-judge.py` 16/16 `ALL_VERDICTS_PASS`、`verify-concurrency.py` 10/10 `CONCURRENCY_PASS`、`run-samples`、SSE、401/跨账号隔离、`n=200` 认证题库压测 `p95 = 1.24ms`）；
  - `make test-e2e`（Playwright Chromium）：**11/11 全部通过（28.5s）**，覆盖未登录跳 `/login`、登录/登出、错误凭证、无效/有效邀请码注册、非管理员 `/admin/invitations` 403、个人主页热力图与资料编辑/吊销其他会话、题库分页/v3 草稿隔离/双语言 AC 实判/SSE/CE 截断/移动端切换。
- **阶段结论**：V0.3（`F0–F4`）所有准出门禁均已实测通过；建议先按 V0.2 与 V0.3 分批提交当前工作区改动（147 处），随后即可正式启动 **V0.4（`G0–G4`）**。
