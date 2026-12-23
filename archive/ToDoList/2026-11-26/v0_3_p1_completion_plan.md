# V0.3 剩余 P1 交付、安全加固与 V0.4 前置收口计划

> 日期：2026-11-26
> 来源：[`archive/report/2026-11-26/v0_3_review.md`](../../report/2026-11-26/v0_3_review.md) §4–§7

## 目标

补齐 V0.3（`F0–F4`）规格中尚未交付的 P1 功能、安全加固与文档/版本一致性，使代码基线具备进入 V0.4（`G0–G4`）的条件。

## 变更清单

### 1. 后端与契约
- **会话续期与期限对齐**：`session.MaxAge` 与 `auth.SessionDuration` 统一为 30 天；`ValidateAndRenewSession` 在剩余寿命 `< 15 天` 时延长数据库 `expires_at` 并同步刷新 Cookie。
- **邀请码大写规范化**：`auth.Service.Register` 对 `inviteCode` 执行 `strings.ToUpper(strings.TrimSpace(...))`。
- **认证安全与幂等**：
  - `CSRFProtect` 覆盖 `/auth/register`、`/auth/login`、`/auth/logout`；
  - `/auth/logout` 改为公开幂等端点（过期/无 Cookie 亦清除 Cookie 并返回 204）；
  - `Login` 始终先执行 Argon2 校验（用户不存在时使用哑元哈希拉平耗时）再判定禁用态，防止账号与状态枚举；
  - `handleGetUserProfile` 对用户名转小写，禁用或未引导账号返回 404；
  - `recordAudit` 失败写 `Warn` 日志，补充登录/注册失败审计。
- **admin 引导与管理视角**：
  - `admin-bootstrap` 支持 `OJ_ADMIN_PASSWORD` 环境变量与 `-if-pending` 幂等开关；`scripts/dev.sh` 自动执行幂等引导；
  - `GET /api/v1/submissions` 支持管理员传 `scope=all` 查看全站提交（非管理员传 `scope=all` 返回 403）；`GET /api/v1/submissions/{id}` 与 `/events` 允许管理员查看任意提交。
- **版本与契约统一**：`version.Version`、`contracts/openapi.yaml` 统一为 `0.3.0`，清理 OpenAPI 与前端残留的“匿名会话”文案。

### 2. 前端与 E2E
- **草稿按用户隔离**：`draft.ts` 升级键为 `modern-oj:draft:v3:${userId}:${slug}:${language}`，同步更新 `problems.$slug.tsx` 与 `draft.test.ts`。
- **个人主页 `/users/$username` 补齐**：
  - 渲染 365 天提交热力图；
  - 本人访问时展示“资料编辑 / 修改密码 / 吊销其他会话”设置面板；
  - 管理员访问 `/submissions` 时支持切换“仅看自己 / 全部提交”。
- **路由与安全细节**：`__root.tsx` `publicPaths` 精确边界匹配；`login.tsx` 校验站内 `redirect` 防开放重定向；清理残留“匿名会话”提示文本。
- **E2E 补齐**：更新 `d4-journey.spec.ts` 适配 V0.3 登录态与 `v3` 草稿键；扩展 `f0-auth.spec.ts` 覆盖“创建邀请码→注册→非管理员 403→个人资料/改密/吊销会话”。
- **约束**：本环境无 `node`/`pnpm`，不增删路由文件以免 `routeTree.gen.ts` 漂移；需在完整环境执行 `make check`、`make test-e2e`、`make verify-judge`。
