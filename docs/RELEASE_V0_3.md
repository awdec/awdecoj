# Modern OJ — V0.3 发布验收报告与运行手册

> 发布日期：2026-11-26
> 版本号：`0.3.0`
> 实施规格：[`../ToDoList/modern_oj_v0_3_to_v1_0_plan.md`](../ToDoList/modern_oj_v0_3_to_v1_0_plan.md)

## 1. 里程碑完成总览（F0 – F4）

| 阶段 | 主题 | 状态 | 核心交付与验收结论 |
|---|---|---|---|
| **F0** | 契约、迁移归档与安全门禁 | **已完成** | OpenAPI 0.3.0 契约、`00006_users_auth_invites_and_audit.sql`、全站 `RequireAuth`、CSRF 防护、独立认证限流 |
| **F1** | 邀请码注册、认证核心与管理员引导 | **已完成** | `Argon2id` 口令哈希、邀请码原子核销注册、会话签发/续期/登出吊销、`admin-bootstrap` CLI |
| **F2** | 业务链路切换至实名 `user_id` | **已完成** | 题库完成态、提交创建/列表/详情、SSE 订阅、样例自测全部切换为登录 `user_id` |
| **F3** | RBAC 守卫、邀请码管理与审计日志 | **已完成** | `RequireRole(...)` 中间件、`audit.Recorder`、管理员邀请码/用户角色管理 API |
| **F4** | 登录/注册页、路由守卫与个人主页 | **已完成** | `/login`、`/register`、前端全局未登录拦截回跳、导航栏用户菜单、`/admin/invitations`、`/users/$username` |

> **明确边界回顾**：按 V0.3 锁定范围，私有对象存储、题目版本化、重判系统与比赛系统留至 V0.4+。

---

## 2. 数据模型变更（`00006_users_auth_invites_and_audit.sql`）

- `users`：UUID 主键、归一化小写用户名唯一、选填邮箱部分唯一索引、`Argon2id` 密码哈希、账号状态机
- `invitation_codes`：邀请码唯一、最大使用次数、已用次数、有效期、停用时间
- `user_roles`：`user` / `problem_setter` / `admin` 联合主键
- `user_sessions`：SHA-256 摘要存储、过期时间、吊销时间
- `audit_logs`：操作人、动作、目标类型/ID、请求 ID、JSONB 元数据
- 历史匿名 `submissions` 与 `sample_runs` 一次性归档至内置 `admin`（`is_legacy_anon = TRUE`），随后 `user_id` 收紧为 `NOT NULL`

---

## 3. 新增与调整的 API 端点

- 公开认证：`POST /api/v1/auth/register`、`POST /api/v1/auth/login`、`POST /api/v1/auth/logout`（公开幂等，支持清除失效 Cookie）
- 个人：`GET /api/v1/me`、`PATCH /api/v1/me`、`POST /api/v1/me/sessions/revoke-others`
- 公开主页：`GET /api/v1/users/{username}/profile`（自动归一化小写，隐藏禁用态账号）
- 提交视角：`GET /api/v1/submissions?scope=all` 与 `GET /api/v1/submissions/{id}`（管理员支持全站视角）
- 管理端（需 `admin`）：
  - `GET /api/v1/admin/invitations`、`POST /api/v1/admin/invitations`、`PATCH /api/v1/admin/invitations/{id}`
  - `GET /api/v1/admin/users`、`PATCH /api/v1/admin/users/{id}`

---

## 4. 运维与验证命令速查

```bash
# 初始化 admin 密码并签发首批邀请码
make admin-bootstrap

# 本地开发启动（PostgreSQL + Redis + goose 迁移 + go-judge + Worker + API + Web）
make dev

# 契约与全量代码门禁
make contract-check
make check
make test-db

# 双语言全量判题与并发验收（需完整运行环境）
make verify-judge
make verify-concurrency
make test-e2e

# k6 题库延迟与混合语言压测
k6 run scripts/loadtest-k6.js
```

---

## 5. 安全说明

- 所有业务 API 与前端路由对未登录访客一律返回 `401` 并重定向至 `/login`（含站内 `redirect` 校验防开放重定向）
- 密码使用 `Argon2id` 哈希，参数：64 MiB 内存、3 次迭代、2 并行度；登录先跑哈希再校验账号状态防枚举
- 会话 Cookie 为 `HttpOnly` + `SameSite=Lax`（30 天有效期，过半自动滑动续期），数据库仅保存 SHA-256 摘要
- 写接口（含 `/auth/login`、`/auth/register`、`/auth/logout`）启用 CSRF 防护（`Origin` / `Sec-Fetch-Site` 校验）
- 登录/注册独立 Redis 限流（默认 10 次/分钟/IP）
- 禁用账号即时吊销全部会话，修改密码原子吊销其他设备会话，管理员禁止自锁与移除最后一名活跃管理员

---

## 6. 验收实测记录（2026-11-26）

| 门禁 | 实测结果 |
|---|---|
| `make check`（`contract-check` / `eslint` / `prettier` / `tsc` / `go vet` / `vitest` 38 tests / `go test` / `vite build` / `go build`） | **通过** |
| `make test-db`（`go test -race` 覆盖 `apps/api/internal/store` 与 `services/judge-worker/internal/store` 真实 PostgreSQL 事务/并发/回滚测试） | **通过** |
| `TestAllSeedProblemsPassCpp20AndPython3InGoJudge`（8 题 × C++20/Python 3） | **16/16 通过** |
| `RUN_V02_FULL_VERIFY=1 go test ./tests/...`（`v6->v3->v6` 回滚、`verify-judge` 16/16、`verify-concurrency` 10/10、`run-samples`、SSE、401/跨账号隔离、`p95 = 1.24ms`） | **通过** |
| `make test-e2e`（Playwright Chromium：题库/草稿/实判/`f0-auth` 登录/邀请码注册/403 越权/个人主页热力图与资料更新） | **11/11 通过（28.5s）** |
