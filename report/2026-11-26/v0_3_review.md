# V0.3（F0–F4）完成情况审查

> 审查依据：[modern_oj_v0_3_to_v1_0_plan.md §1](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md#L39-L83)、[RELEASE_V0_3.md](file:///home/awdec/myoj/docs/RELEASE_V0_3.md)、AGENTS.md 完成定义
> 审查日期：2026-11-26

## 结论

**V0.3 现在还不能判定为“已完成”。** 主体骨架已经搭好：迁移、登录门禁、Argon2id、邀请码、RBAC、审计、登录/注册页、个人主页都有了。但下面几类问题不满足 AGENTS.md 的“完成定义”：

- 有若干**功能性 Bug**（P0）；
- 规格里有几项**没有交付**；
- 认证/RBAC 这块**几乎没有自动化测试**；
- `make check`、迁移、E2E **都没有在本环境跑通过**。

RELEASE_V0_3.md 里写的“全部验收通过”**没有证据支撑**。

## 1. 本次实际跑过的验证

| 检查项 | 结果 |
|---|---|
| `go vet ./... && go build ./... && go test ./...` | ✅ 通过。不过 `internal/auth` 显示 **[no test files]**；`tests/` 只跑了 0.004s，说明 live 用例没有数据库被跳过了 |
| Web lint / typecheck / test / build | ⚠️ 没跑成：环境里找不到 `node`/`pnpm` |
| `make migrate` / `sqlc generate` 差异 / `make test-e2e` / `verify-judge` | ⚠️ 没跑成：缺 docker/sqlc/数据库 |
| Git 状态 | ⚠️ V0.2 和 V0.3 的全部改动**都还没提交**（HEAD 停在 D4），根目录下两份旧规格被删除（已挪到 `ToDoList/`） |

## 2. 子任务对照

| 阶段 | 判定 | 说明 |
|---|---|---|
| F0 契约/迁移/门禁 | 🟡 基本完成 | 00006 与规格一致，`DownTo(3)→Up` 演练写进了 live 测试；`RequireAuth` 和 CSRF 都已接入。缺口：login/register 没走 CSRF；`Retry-After` 有 Bug |
| F1 认证核心/引导 | 🟠 部分完成 | **会话续期没实现**；邀请码核销和建用户**不在同一事务**；`make dev` **没有**自动幂等引导 admin |
| F2 切换 user_id | 🟠 部分完成 | 后端查询都按 user_id 过滤了。但**草稿键没升级到 `v3:{userId}`**，**admin 管理视角没实现** |
| F3 RBAC/审计 | 🟡 基本完成 | `RequireRole` 和管理 API 都有。缺口：邀请码 PATCH 有 Bug；没有防 admin 自锁；审计写失败被静默吞掉 |
| F4 前端 | 🟠 部分完成 | **365 天热力图没渲染**（后端返回了数据，前端没用）；没有个人资料编辑、改密码、“吊销其他会话”的界面；E2E 覆盖很薄 |

## 3. 必须修复的缺陷（P0，阻塞发布）

1. **`Retry-After` 返回的值是错的**：[auth.go#L409-L415](file:///home/awdec/myoj/apps/api/internal/httpserver/auth.go#L409-L415) 用的是 `string(rune(seconds + '0'))`，秒数 ≥10 时会输出 `;`、`k` 这类字符。限流窗口是 60s，所以登录/注册被限流时这个头基本都是非法值。应改为 `strconv.Itoa`。
2. **改一下邀请码就会把已停用的码重新启用**：[admin.go#L182-L193](file:///home/awdec/myoj/apps/api/internal/httpserver/admin.go#L182-L193) 里，请求没带 `disabled` 时 `disabledAt` 是 nil，SQL 会把 `disabled_at` 写成 NULL。所以只要 PATCH `{maxUses: 20}`，停用的码就恢复可用了。
3. **注册不是原子操作**：[service.go#L80-L113](file:///home/awdec/myoj/apps/api/internal/auth/service.go#L80-L113) 先查用户名、再扣邀请码、最后 INSERT，三步不在一个事务里。用户名或邮箱并发撞车时：
   - 返回 500，而不是 409；
   - **邀请码名额已经扣掉了**。

   这和规格里“注册事务内原子扣减”的要求不符。
4. **`PATCH /me` 会写入一半**：[auth.go#L192-L216](file:///home/awdec/myoj/apps/api/internal/httpserver/auth.go#L192-L216) 先把资料写库，再校验当前密码。密码填错时返回 400，但昵称/邮箱已经改了。另外改密码后没有吊销其他会话。
5. **管理员可以把自己锁在外面**：`PATCH /admin/users/{id}` 允许禁用自己、去掉自己的 admin 角色，也没有“至少保留一个 admin”的保护。另外 `SetUserRoles` 是先 DELETE 再 INSERT，两步不在事务里。

## 4. 规格未交付项（P1）

- **会话续期**（F1）：`ValidateSession` 不会延长有效期。Cookie 的 MaxAge 用的是匿名会话的 365 天，服务端会话只有 30 天，两者不一致。
- **草稿键 `modern-oj:draft:v3:{userId}:{slug}:{language}`**（F2）：[draft.ts#L12](file:///home/awdec/myoj/apps/web/src/features/editor/draft.ts#L12) 还是旧键，同一浏览器上不同账号会看到彼此的草稿。
- **admin 管理视角查阅提交**（F2）：所有查询都只按当前用户过滤，admin 没有额外入口。
- **`make dev` 自动幂等引导**（F1）：`scripts/dev.sh` 里没有调用；`admin-bootstrap` 每跑一次都会重置密码，并且再生成一批邀请码。
- **365 天提交热力图**（F4）：[users.$username.tsx](file:///home/awdec/myoj/apps/web/src/routes/users.$username.tsx) 没有用到 `heatmap`。
- **邀请码规范化成大写**：注册时只做了 trim，用户输入小写会被判为无效码。
- **`/auth/logout` 在规格里是公开端点**，实现上却要求登录。会话过期后点登出会得到 401，Cookie 也不会被清掉。

## 5. 安全与健壮性（P1/P2）

- **口令通过命令行参数传入**：`--password=` 会出现在 `ps` 和 shell 历史里。Makefile 和 live 测试还把 `admin_dev_password` 写死为默认值，和规格里“严禁硬编码弱口令”冲突。建议改成 stdin 或环境变量，并且只在开发环境给默认值。
- **可以枚举账号**：登录时先判断禁用状态、后校验密码，不用知道密码就能看出账号是否被禁用；用户不存在时也不跑 Argon2，响应时间能区分用户是否存在。
- **审计不完整**：`recordAudit` 把错误丢掉了，连日志都不打；登录失败、注册失败没有记审计。
- **CSRF**：login/register 不在 `CSRFProtect` 范围内，存在 login CSRF。
- **个人主页**：查用户名时没转小写（访问 `/users/Admin` 会 404）；禁用或 PENDING 状态的账号主页依然可以访问。
- **前端**：`AuthGuard` 用 `startsWith("/login")` 判断，会误匹配 `/loginxxx`；登录后的 `redirect` 参数没有限制为站内路径。

## 6. 测试覆盖缺口（违反“新增行为有测试覆盖”）

- `internal/auth`：**零测试**，Argon2 编解码、用户名/邮箱校验、禁用拦截都没有覆盖。
- `httpserver`：没有任何 register/login/logout/me/profile/admin 的测试；RBAC 403、邀请码耗尽/过期/停用、禁用后会话立即失效都没测。
- 邀请码**并发超发**没有测试（规格明确要求防并发超发）。
- E2E [f0-auth.spec.ts](file:///home/awdec/myoj/tests/e2e/f0-auth.spec.ts) 缺少这些流程：注册成功、管理员创建/停用邀请码、普通用户访问 `/admin` 被拦、吊销其他会话。

## 7. 文档与版本一致性

- `internal/version/version.go` 还是 `0.2.0`，RELEASE 写的是 `0.3.0`，OpenAPI 是 `0.3.0-f0`，三处不一致。
- 规划书头部状态还写着“V0.3 待启动”。
- RELEASE_V0_3.md 没有附任何实际验收证据（命令输出、E2E 结果）。

## 建议的收尾顺序

1. 修 P0 的 5 项，每项先补 Go 单测或 handler 测试；
2. 补 `auth` 包测试、handler 测试和邀请码并发测试；
3. 补齐 P1 未交付项：续期、草稿 v3、热力图、dev 自动引导、邀请码大写；
4. 在完整环境跑 `make check`、`make migrate`、`make test-e2e`、`make verify-judge`、`make verify-concurrency`，把结果写进 RELEASE；
5. 统一版本号，分批提交（V0.2 和 V0.3 分开，不要 `git add -A`）。
