# V0.3 P0 缺陷修复与认证/管理测试补齐报告

> 日期：2026-11-26
> 对应计划：[`archive/ToDoList/2026-11-26/v0_3_p0_fix_plan.md`](../../ToDoList/2026-11-26/v0_3_p0_fix_plan.md)

## 1. 修复清单

1. **规范化 `AGENTS.md` 目录约定**：新增“工作计划与工作报告存放约定”章节，要求工作计划入 `ToDoList/YYYY-MM-DD/`、工作报告入 `report/YYYY-MM-DD/`。
2. **修复 `Retry-After` 编码缺陷**（[`auth.go`](../../../apps/api/internal/httpserver/auth.go)）：`retrySeconds` 由 `string(rune(seconds + '0'))` 改为 `strconv.Itoa(seconds)`，避免 ≥10 秒时输出非数字 ASCII 字符。
3. **修复 `PATCH /api/v1/admin/invitations/{id}` 误重新启用已停用邀请码**（[`admin.go`](../../../apps/api/internal/httpserver/admin.go)）：未传 `disabled` 字段时保留 `existing.DisabledAt`；仅在显式传 `true`（未停用时记录当前时间）或 `false`（清空 `DisabledAt`）时变更状态。
4. **修复注册流程非原子与名额泄漏**（[`types.go`](../../../apps/api/internal/store/types.go)、[`users_tx.go`](../../../apps/api/internal/store/users_tx.go)、[`service.go`](../../../apps/api/internal/auth/service.go)）：
   - 将邀请码扣减、创建用户、授予默认 `user` 角色合并至单事务 `Postgres.RegisterUser`（Argon2id 哈希仍在事务外完成，避免持锁）；
   - PostgreSQL 唯一约束冲突（`users_username_key` / `users_email_unique_idx`）映射为 `ErrUsernameTaken` / `ErrEmailTaken`，由服务层转为 `ErrUserExists` / `ErrEmailExists`（HTTP 409），失败回滚不消耗邀请码名额。
5. **修复 `PATCH /api/v1/me` 部分写入与改密不吊销其他会话**（[`auth.go`](../../../apps/api/internal/httpserver/auth.go)、[`users_tx.go`](../../../apps/api/internal/store/users_tx.go)）：
   - 先完成全部字段与当前密码校验及新密码哈希，再通过 `UpdateUserProfile` 单事务更新资料、密码并吊销除当前会话外的所有其他会话。
6. **修复管理员自锁风险与角色变更非原子**（[`admin.go`](../../../apps/api/internal/httpserver/admin.go)、[`users_tx.go`](../../../apps/api/internal/store/users_tx.go)、[`users.sql`](../../../db/queries/users.sql)）：
   - `handleUpdateUser` 拒绝管理员禁用自身或移除自身 `admin` 角色（返回 409 `cannot_modify_self`），并对入参 `roles` 去重；
   - 新增 `Postgres.AdminUpdateUser` 单事务完成状态更新、禁用时全量吊销会话、角色重建，并以 `pg_advisory_xact_lock` + `CountActiveAdmins` 保证全站至少保留 1 名 `ACTIVE` 管理员（否则回滚并返回 409 `last_admin`）。
7. **额外发现并修复 `VerifyPassword` 致命 Panic**（[`password.go`](../../../apps/api/internal/auth/password.go)）：
   - 测试过程中发现 `decodeHash` 未填充 `p.keyLength`，导致 `VerifyPassword` 调用 `argon2.IDKey` 时传入 `keyLen = 0` 并触发 `blake2b.(*digest).Write` 空指针 panic；已补充 `p.keyLength = uint32(len(hash))` 及参数/盐值/摘要非空校验。

## 2. 新增测试与验证结果

| 测试文件 | 覆盖范围 |
|---|---|
| [`password_test.go`](../../../apps/api/internal/auth/password_test.go) | Argon2id 编码校验、随机盐、错误口令、畸形/不兼容版本哈希（直接捕获原 `keyLength=0` panic） |
| [`service_test.go`](../../../apps/api/internal/auth/service_test.go) | 注册校验、过期/停用/耗尽邀请码、撞名/撞邮箱/事务失败保留名额、登录状态机、会话校验与登出 |
| [`storetest/memory.go`](../../../apps/api/internal/store/storetest/memory.go) | 镜像 PostgreSQL 事务与最后管理员保护语义的内存测试替身 |
| [`auth_admin_test.go`](../../../apps/api/internal/httpserver/auth_admin_test.go) | 全站 401 门禁、注册→`/me`→登出链路、`Retry-After` 整数校验、`PATCH /me` 原子性与吊销其他会话、CSRF 跨站拦截、非管理员 403、邀请码停用态保留、管理员自锁与最后管理员 409、禁用即时吊销会话 |
| [`postgres_users_test.go`](../../../apps/api/internal/store/postgres_users_test.go) | 真实 PostgreSQL 并发注册抢单次邀请码、撞名回滚名额、最后管理员保护、改密吊销其他会话与 `00006` 迁移归档/`v6->v5->v6` 回滚演练 |
| [`store_test.go`](../../../services/judge-worker/internal/store/store_test.go) | 修复 V0.3 `submissions.user_id NOT NULL` 导致的测试建行失败，恢复多 Worker 竞争/租约过期/超限测试 |

### 命令执行记录

- `gofmt -w apps/api/ services/judge-worker/`：全部对齐，无未格式化文件。
- `REQUIRE_DB_TESTS=1 TEST_DATABASE_URL="postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable" go test -count=1 -v ./apps/api/internal/store/... ./services/judge-worker/internal/store/...`：
  - `apps/api/internal/store` 5 项测试全部通过（含 4 项真实 PostgreSQL 集成与迁移回滚测试）；
  - `services/judge-worker/internal/store` 3 项测试全部通过（因本环境无 `gcc`，未加 `-race`）；
  - 已同步将 `./apps/api/internal/store/...` 纳入 [`Makefile`](../../../Makefile#L104-L105) 的 `test-db` 目标。
- `go vet ./...`、`go build ./...`、`go test -count=1 ./...`：全部通过；[`v02_e2e_test.go`](../../../tests/v02_e2e_test.go) 仍需同时启动 `go-judge`（`RUN_V02_FULL_VERIFY=1`）时才会执行。
