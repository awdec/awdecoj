# V0.3 P0 缺陷修复与认证/管理测试补齐计划

> 日期：2026-11-26
> 来源：[`archive/report/2026-11-26/v0_3_review.md`](../../report/2026-11-26/v0_3_review.md) §3、§6

## 范围

| # | 缺陷 | 修复方案 | 验收 |
|---|---|---|---|
| 1 | `Retry-After` 对 ≥10 秒输出非数字字符 | `retrySeconds` 改用 `strconv.Itoa` | handler 测试断言头为 1–60 的整数 |
| 2 | PATCH 邀请码未带 `disabled` 时清空 `disabled_at`，停用码被重新启用 | 默认沿用 `existing.DisabledAt`；`true` 且未停用时置当前时间、`false` 显式启用 | handler 测试：改 `maxUses` 不影响停用态；显式启用/停用生效 |
| 3 | 注册时邀请码核销与建用户非原子，撞名返回 500 且名额泄漏 | 新增 `store.RegisterUser` 单事务完成核销 + 建用户 + 默认角色；唯一约束冲突映射为 `ErrUsernameTaken`/`ErrEmailTaken` → 409；Argon2 哈希在事务外 | 单测：存储层冲突映射为 409；auth service 单测覆盖错误映射 |
| 4 | `PATCH /me` 先写资料再校验旧密码，失败时半写；改密不吊销其他会话 | 先完成全部校验与哈希，再以单事务写资料 + 口令 + 吊销其他会话 | handler 测试：错误旧密码时资料不变；改密后其他会话失效、当前会话保留 |
| 5 | 管理员可禁用自己/移除自身 admin，无最后管理员保护；角色更新非事务 | 新增 `store.AdminUpdateUser` 事务（advisory lock 串行化，更新后校验活跃 admin ≥1，禁用即吊销会话）；handler 拒绝针对自身的禁用/降权 | handler 测试：自禁用/自降权 409；最后管理员 409；禁用他人吊销会话 |

## 测试补齐

- `internal/auth`：Argon2id 编解码与错误哈希、注册校验（用户名/密码/邮箱）、邀请码与冲突映射、登录（错误口令/禁用/待引导）、会话校验与登出。
- `httpserver`：注册→`/me`→登出全链路、无效邀请码、登录失败、未登录 401、非管理员 403、CSRF 跨站拒绝、上述 5 项缺陷回归。
- 存储层事务需真实 PostgreSQL：补 `REQUIRE_DB_TESTS` 守卫的集成测试（撞名不泄漏名额、并发核销不超发、最后管理员保护），本环境无数据库时跳过并在报告中注明。

## 不在本次范围

会话续期、草稿键 v3、热力图、邀请码大写规范化、admin 管理视角等 P1 项另行处理。
