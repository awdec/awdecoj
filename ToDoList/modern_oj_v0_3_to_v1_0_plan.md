# Modern OJ — V0.3 至 V1.0 小版本规划任务书（附 V1.1 比赛衔接契约）

> **原位归档** · 以下为历史规格，版本与勾选状态仅代表当时记录。参见[当前任务](README.md)。

> 状态：**V0.3（F0–F4）、V0.4（G0–G4）、V0.5（H0–H4）、V1.0（R0–R4，`v1.0.0`）与 V1.0.1（P0，`v1.0.1`）已完成验收** · 当前基线 `v1.0.1` · 下一阶段 V1.1 比赛系统暂停
> 制定日期：2026-11-26
> 已完成基线：[`modern_oj_demo_v0_1_spec.md`](./modern_oj_demo_v0_1_spec.md)（D0–D4） · [`modern_oj_v0_2_spec.md`](./modern_oj_v0_2_spec.md)（E0–E4，见 [`../docs/RELEASE_V0_2.md`](../docs/RELEASE_V0_2.md)）
> 上位路线：[`modern_oj_roadmap_v1.md`](./modern_oj_roadmap_v1.md)

---

## 0. 已锁定范围裁定与版本节奏总览

> **当前基线标注**：截至 V0.2，仓库**尚未实现用户系统**，现有题库做题、自测与提交历史均基于浏览器匿名会话（`oj_session` SHA-256 摘要）运行。

经 2026-11-26 决策确认，锁定以下全局规则：
1. **比赛系统后移至 `V1.1`**：ICPC 赛制、封榜榜单与赛时题库隔离整体放到 `V1.1` 实施，仅在 V0.4/V0.5 数据模型与队列优先级中预留零返工扩展位。
2. **未登录访客全站拦截（V0.3 起生效）**：除健康探针（`/api/v1/healthz`、`/api/v1/readyz`）与认证公开端点（`/api/v1/auth/login`、`/api/v1/auth/register`、`/api/v1/auth/logout`）外，**所有业务 API 与前端路由对未登录访客一律返回 `401` 并重定向至登录页 `/login`**（携带 `?redirect=` 登录后回跳）。
3. **邀请码制注册 + 邮箱选填**：注册必须提供有效**邀请码（`inviteCode`）** + `username` + `password`；**邮箱（`email`）为选填项**（非空时做格式与唯一性校验）。
4. **历史匿名提交统一归档至 `admin`**：由于当前尚未建设用户系统，V0.3 迁移接入账号体系时，无需实现复杂的客户端匿名认领流程——库内已有的 V0.1/V0.2 匿名提交与自测记录**一次性统一归属到内置 `admin` 账号名下**（标注为历史匿名归档），随后将 `submissions.user_id` 与 `sample_runs.user_id` 直接收紧为 `NOT NULL`。
5. **原生 Ubuntu 离线开发韧性**：开发与生产环境统一为原生 Ubuntu / Linux；所有本地开发依赖（Redis、对象存储）均提供内置离线回环兜底，不强依赖直连 Docker Hub 拉取新镜像。

```mermaid
flowchart LR
  V02["已完成: V0.2 (E0-E4)<br/>匿名态双语言判题 + 自测 + SSE"] --> V03["V0.3 (F0-F4)<br/>登录门禁 · 邀请码注册 · 个人主页"]
  V03 --> V04["V0.4 (G0-G4)<br/>对象存储 · 题目版本化 · 出题后台"]
  V04 --> V05["V0.5 (H0-H4)<br/>分级队列 · 重判系统 · 误差比较器"]
  V05 --> V10["V1.0 (R0-R4)<br/>工作台视觉 · 安全门禁 · 正式发布"]
  V10 -.-> V11["V1.1 (预留衔接)<br/>ICPC 比赛系统 · 封榜榜单"]
```

| 版本 | 代号区间 | 核心交付物 | 预计数据库迁移 | 准出标志（Exit Gate） |
|---|---|---|---|---|
| **V0.3** | `F0–F4` | 全站登录拦截、邀请码注册（邮箱选填）、会话吊销、历史匿名数据归档 `admin`、RBAC + 审计、个人主页 | `00006_users_auth_invites_and_audit.sql` | 未登录访问任意业务页均跳 `/login`；邀请码注册/吊销/越权拦截与 E2E 全绿 |
| **V0.4** | `G0–G4` | S3/MinIO 私有测试包、Worker CAS 磁盘缓存、ZIP 安全上传、题目/标签后台 | `00007_problem_versions_and_testsets.sql` | 后台零 SQL 新建含隐藏 ZIP 测试包题目并双语言标程验题通过 |
| **V0.5** | `H0–H4` | Outbox + Redis Streams 高低优队列、单条/整题重判、`judge_attempts`、`float_eps` 比较器 | `00009_outbox_attempts_and_rejudge.sql`、`00010_judge_attempts_checker_snapshot.sql` | 整题重判百条旧提交期间，前台新提交仍保持低延迟优先完成 |
| **V1.0** | `R0–R4` | 登录后总览首页 `/`、`Ctrl+K` 命令面板、防滥用/XSS 审计、最小权限拆分、PG+对象存储联合冷备恢复演练 | `00011`、`00012`、`00013` | 首屏 JS gzip `≤ 250 KiB`、Web Vitals 达标、安全与灾备演练签收（已达成） |

---

## 1. V0.3 任务书：全站登录门禁、邀请码注册与个人中心（`F0–F4`）

### 1.1 版本目标与边界
- **必做**：
  - 全站登录门禁（未登录访问前端任意非 `/login`、`/register` 路由一律拦截至 `/login`；API 统一返回 `401 UNAUTHORIZED`）；
  - `用户名 + 密码 + 邀请码`（邮箱选填）注册与 `Argon2id` 登录认证；
  - 邀请码管理（支持单码可用次数上限、有效期、停用与备注，管理员可在后台/CLI 创建与查看）；
  - 可吊销服务端 `HttpOnly` 会话与 CSRF 防护；
  - V0.1/V0.2 遗留匿名提交记录统一归档绑定至 `admin` 账号；
  - RBAC（`user` / `problem_setter` / `admin`）、`audit_logs` 与站内个人主页 `/users/$username`。
- **不做**：未登录访客公开浏览模式、客户端匿名历史认领弹窗、第三方 OAuth、外部 SMTP 邮件发送强依赖、头像文件上传（初版采用确定性首字母/几何头像）。

### 1.2 数据模型与契约设计（`00006_users_auth_invites_and_audit.sql`）
- `users`：
  - `id UUID PK`、`username TEXT UNIQUE`（归一化小写唯一，`^[a-z0-9_]{3,24}$`）
  - `email TEXT NULL`（**选填**；建立部分唯一索引 `CREATE UNIQUE INDEX ... ON users (lower(email)) WHERE email IS NOT NULL`）
  - `display_name TEXT`、`bio TEXT`、`password_hash TEXT`（`Argon2id`；迁移预置的 `admin` 占位行初始为未激活态，严禁硬编码弱口令，须由 `admin-bootstrap` 或开发环境显式初始化后方可登录）
  - `status TEXT`（`'PENDING_BOOTSTRAP' | 'ACTIVE' | 'DISABLED'`）
  - `invite_code_id UUID NULL REFERENCES invitation_codes(id)`、`created_at`、`updated_at`
- `invitation_codes`：
  - `id UUID PK`、`code TEXT UNIQUE`（规范化大写/高辨识度字符集）
  - `note TEXT`（用途标注，如“2026 秋季新生训练”）
  - `max_uses INT NOT NULL`（`0` 表示不限次数，正整数表示最大注册人数）
  - `used_count INT NOT NULL DEFAULT 0`
  - `expires_at TIMESTAMPTZ NULL`、`disabled_at TIMESTAMPTZ NULL`
  - `created_by UUID REFERENCES users(id)`、`created_at`
  - 注册事务内通过 `UPDATE invitation_codes SET used_count = used_count + 1 WHERE code = $1 AND disabled_at IS NULL AND (expires_at IS NULL OR expires_at > now()) AND (max_uses = 0 OR used_count < max_uses)` 原子扣减名额，杜绝并发超发。
- `user_roles`：`(user_id, role)` 联合主键，`role IN ('user', 'problem_setter', 'admin')`。
- `user_sessions`：`id UUID PK`、`user_id UUID NOT NULL`、`token_hash TEXT UNIQUE`（仅存 SHA-256 原始摘要）、`user_agent TEXT`、`ip_prefix TEXT`、`expires_at TIMESTAMPTZ`、`revoked_at TIMESTAMPTZ NULL`、`created_at`。
- **历史匿名数据一次性归档至 `admin`**：
  - 迁移 `00006` 创建固定标识的系统内置 `admin` 账号行（赋予 `'admin'` 角色），将现有 `submissions` 与 `sample_runs` 表中全部历史记录一次性回填 `user_id = admin.id`，并标记 `is_legacy_anon = TRUE`（便于区分 V0.2 前匿名测试产物）；
  - 回填完成后直接施加 `ALTER TABLE submissions ALTER COLUMN user_id SET NOT NULL` 与 `ALTER TABLE sample_runs ALTER COLUMN user_id SET NOT NULL`，彻底消除后续代码的双态可空复杂度；
  - 新增索引 `idx_submissions_user_created (user_id, created_at DESC)` 与 `idx_submissions_user_problem (user_id, problem_id, verdict)`。
- `audit_logs`：`id BIGSERIAL PK`、`actor_user_id UUID NULL`、`action TEXT`、`target_type TEXT`、`target_id TEXT`、`request_id TEXT`、`metadata JSONB`、`created_at`。
- **新增 OpenAPI 端点**：
  - 公开认证端点：`POST /api/v1/auth/register`（校验 `username`、`password`、`inviteCode`、可选 `email`）、`POST /api/v1/auth/login`、`POST /api/v1/auth/logout`
  - 登录态个人端点：`GET /api/v1/me`、`PATCH /api/v1/me`（修改昵称/选填邮箱/简介/密码）、`POST /api/v1/me/sessions/revoke-others`、`GET /api/v1/users/{username}/profile`
  - 管理端账号与邀请码端点（需 `admin`）：`GET /api/v1/admin/invitations`、`POST /api/v1/admin/invitations`、`PATCH /api/v1/admin/invitations/{id}`（停用/延期/扩容）、`GET /api/v1/admin/users`、`PATCH /api/v1/admin/users/{id}`（启停账号/分配 `problem_setter` 角色）

### 1.3 子任务拆解
- **`F0` 契约、迁移归档与安全门禁**：更新 `contracts/openapi.yaml` 并生成前端类型；编写 `00006` 迁移（含预置 `admin` 归档历史匿名提交测试与 `v6 -> v5 -> v6` 回滚演练）；实现全站 `RequireAuth` 认证中间件、写接口 CSRF 防护（`SameSite=Lax` + `Origin`/`Sec-Fetch-Site` 校验）及登录/注册/邀请码试探独立 Redis 限流。
- **`F1` 邀请码注册、认证核心与管理员引导**：实现 `Argon2id` 口令哈希、邀请码原子核销注册、登录会话签发/续期/登出吊销、禁用态即时拦截；提供 `apps/api/cmd/admin-bootstrap` CLI（生产环境设置首个 `admin` 强口令并签发首批邀请码；`make dev` 本地开发环境自动完成开发态 `admin` 与开发邀请码幂等引导，同步升级 `verify-judge.py` 与 `verify-concurrency.py` 先登录后测试）。
- **`F2` 业务链路切换至实名 `user_id`**：题库完成态（`SOLVED`/`ATTEMPTED`）、提交创建、提交列表/详情归属校验、SSE `/events` 订阅与样例自测全面切换为校验当前登录 `user_id`（`admin` 可额外查阅管理视角）；前端本地草稿键升级为 `modern-oj:draft:v3:{userId}:{slug}:{language}`。
- **`F3` RBAC 守卫、邀请码管理与审计日志**：实现 `RequireRole(...)` 中间件、`audit.Recorder` 以及管理员邀请码/用户角色管理 API。
- **`F4` 登录/注册页、路由守卫与个人主页**：新增精致深色科技感 `/login` 与 `/register`（含邀请码必填与选填邮箱）、前端全局未登录拦截回跳、导航栏用户菜单、管理员 `/admin/invitations` 邀请码面板以及 `/users/$username` 个人主页（AC 统计、语言分布、365 天提交热力图、近期提交），补齐 Playwright 端到端回归。

---

## 2. V0.4 任务书：私有对象存储、题目版本化与出题后台（`G0–G4`）

### 2.1 版本目标与边界
- **必做**：引入 S3 兼容私有对象存储（CI/生产使用 MinIO 或 S3，本地开发同时内置 `file://` 本地目录驱动保证离线零拉镜像可用）、题目草稿/发布/归档生命周期、不可变测试集版本 `test_sets`、ZIP 测试包安全上传校验、Judge Worker 本地内容寻址缓存（CAS）、可视化出题管理后台 `/admin/problems`。
- **不做**：公开图床任意富媒体外链直传、多人实时协同锁编辑。

### 2.2 数据模型与契约设计（`00007_problem_versions_and_testsets.sql`）
- `problems` 扩展：新增 `visibility TEXT NOT NULL DEFAULT 'PUBLIC'`（枚举：`'DRAFT' | 'PUBLIC' | 'CONTEST_ONLY' | 'ARCHIVED'`，其中 `CONTEST_ONLY` 为 V1.1 赛题提前预留）、`active_version_id UUID`、`active_testset_id UUID`。
- `problem_versions`：`id UUID PK`、`problem_id UUID`、`version_num INT`、`statement_md TEXT`、`time_limit_ms INT`、`memory_limit_kb INT`、`language_overrides JSONB`、`created_by UUID`、`created_at`。
- `test_sets`：`id UUID PK`、`problem_id UUID`、`version_num INT`、`storage_key TEXT`（私有桶对象键）、`archive_sha256 TEXT`、`case_count INT`、`total_uncompressed_bytes BIGINT`、`checker_type TEXT NOT NULL DEFAULT 'standard'`（预留 `'standard' | 'float_eps' | 'spj'`）、`checker_config JSONB`、`status TEXT`（`'VALIDATING' | 'READY' | 'FAILED'`）、`created_by UUID`、`created_at`。
- `test_case_manifests`：保存 `(testset_id, ordinal, is_sample, input_object_key, output_object_key, input_sha256, output_sha256, input_bytes, output_bytes)`；将 `P1001`–`P1008` 平滑迁移为默认对象存储测试集。
- `submissions` 扩展：记录判题时绑定的 `problem_version_id` 与 `testset_id`。
- **新增管理端 OpenAPI 端点**（均需 `problem_setter` 或 `admin` 角色 + 写 `audit_logs`）：
  - `GET /api/v1/admin/problems`、`POST /api/v1/admin/problems`、`GET /api/v1/admin/problems/{id}`、`PUT /api/v1/admin/problems/{id}`
  - `POST /api/v1/admin/problems/{id}/publish`、`POST /api/v1/admin/problems/{id}/archive`
  - `POST /api/v1/admin/problems/{id}/testsets`（上传 ZIP 测试数据包并安全解包校验）
  - `POST /api/v1/admin/problems/{id}/activate-testset`
  - `POST /api/v1/admin/problems/{id}/verify-solution`（在 `go-judge` 中对目标 `testset_id` 运行标程并返回耗时/内存水位报告）
  - `GET /api/v1/admin/tags`、`POST /api/v1/admin/tags`

### 2.3 子任务拆解
- **`G0` 对象存储抽象与版本化迁移（已完成）**：实现 `internal/objstore`（S3/MinIO + 本地 `file://` 目录双驱动）；完成 `00007` 迁移与 `P1001`–`P1008` 种子归档。验收记录见 `../archive/report/2026-11-26/v0_4_g0_report.md`。
- **`G1` ZIP 测试包安全解析管线（已完成）**：拒绝 `..` 路径穿越、绝对路径与符号链接，限制压缩包体积 `≤ 64 MiB`、解压总体积 `≤ 256 MiB`、文件数 `≤ 400`，自动配对 `*.in`/`*.out`（兼容 `.ans`）、规范化换行符并写入私有存储。验收记录见 `../archive/report/2026-11-26/v0_4_g1_report.md`。
- **`G2` Judge Worker 本地 CAS 缓存（已完成）**：按 `testset_id + archive_sha256` 缓存在受限本地目录（`0700`），`singleflight` 防并发重复下载，支持磁盘上限 LRU 自动清理。验收记录见 `../archive/report/2026-11-26/v0_4_g2_report.md`。
- **`G3` 管理端题库 API 与标程验题（已完成）**：实现草稿创建、版本保存、普通用户可见性隔离（严格仅暴露 `PUBLIC`）、标程沙箱验题与审计日志；Go 单测、OpenAPI 契约与 PostgreSQL 集成测试已通过。验收记录见 `../archive/report/2026-11-26/v0_4_g3_g4_report.md`。
- **`G4` 出题工作台 `/admin/problems`（已完成）**：实现管理端导航与角色守卫、Markdown + KaTeX 双栏实时预览、样例编辑、ZIP 拖拽上传清单检视、标程一键验题及 Playwright E2E；`make check`、`go test -race ./...`、`make verify-judge` 与 `make test-e2e` 全量通过。验收记录见 `../archive/report/2026-11-26/v0_4_g3_g4_report.md` 与 `../docs/RELEASE_V0_4.md`。

---

## 3. V0.5 任务书：分级队列演进、重判系统与比较器扩展（`H0–H4`）

### 3.1 版本目标与边界
- **必做**：落地 Transactional Outbox + Redis Streams 分级消费队列、历史评测尝试表 `judge_attempts`、单条/整题批量重判（Rejudge）及用户完成态幂等重算、内置浮点数误差比较器 `float_eps`、后台重判与队列健康监控台。
- **不做**：用户任意自定义 C++ SPJ 源码编译上线（本阶段提供 `standard` + `float_eps` 并冻结沙箱 SPJ 协议，自定义 SPJ 放 V1.1+）。

### 3.2 数据模型与契约设计（`00009_outbox_attempts_and_rejudge.sql`、`00010_judge_attempts_checker_snapshot.sql`）
- `outbox_events`：`id BIGSERIAL PK`、`topic TEXT`（`'judge.contest' | 'judge.realtime' | 'judge.rejudge'`）、`payload JSONB`、`created_at`、`published_at TIMESTAMPTZ NULL`。
- `judge_attempts`：`id UUID PK`、`submission_id UUID`、`attempt_no INT`、`trigger_reason TEXT`（`'INITIAL' | 'LEASE_RECOVERY' | 'ADMIN_REJUDGE'`）、`testset_id UUID`、`worker_id TEXT`、`verdict TEXT`、`time_ms INT`、`memory_kb INT`、`judge_env_version TEXT`、`started_at`、`finished_at`。
- `rejudge_batches`：`id UUID PK`、`problem_id UUID NULL`、`testset_id UUID`、`requested_by UUID`、`total_count INT`、`completed_count INT`、`status TEXT`、`created_at`、`finished_at`。
- `submissions` 补充：支持管理员取消卡死任务（`CANCELLED`）；预留可空 `contest_id UUID NULL` 供 V1.1 赛时提交关联。
- **新增管理端 OpenAPI 端点**：
  - `POST /api/v1/admin/submissions/{id}/rejudge`
  - `POST /api/v1/admin/problems/{id}/rejudge`
  - `GET /api/v1/admin/rejudge-batches`、`GET /api/v1/admin/rejudge-batches/{id}`
  - `GET /api/v1/admin/system/queue-overview`

### 3.3 子任务拆解
- **`H0` ADR-0002 与迁移落地（已完成）**：编写 `docs/adr/0002-tiered-streams-and-rejudge.md` 与 `db/migrations/00009_outbox_attempts_and_rejudge.sql`（含 `00009 -> 00008 -> 00009` 回滚实测），固化 Outbox + Redis Streams 与 PostgreSQL `claim_token` 双保险边界。
- **`H1` Outbox 发布器与优先级调度器（已完成）**：Worker 按 `contest > realtime > rejudge` 加权消费并防饥饿（Redis 不可用时回退 DB 优先级扫描），MiniServer 与实库集成测试已通过。
- **`H2` 单条/批量重判与统计一致性（已完成）**：重判前归档旧结论至 `judge_attempts`，按当前激活 `testset_id` 重跑，支持批量进度与 `CANCELLED` 取消任务，Go 单测与 PostgreSQL 集成测试已通过。
- **`H3` `float_eps` 误差比较器（已完成）**：支持配置 `abs_eps` / `rel_eps`（默认 `1e-6`，拦截 `NaN`/`Inf`），新增双语言浮点夹具与 Worker 判题/验题单测。
- **`H4` 管理端重判与运维视图（已完成）**：构建 `/admin/rejudge` 批次进度页、单提交多轮 `judge_attempts` 对比抽屉、`/admin/system` 队列健康面板、测试集 `float_eps` 面板与 [h4-rejudge-and-float.spec.ts](file:///home/awdec/myoj/tests/e2e/h4-rejudge-and-float.spec.ts)；`apps/web/src/routeTree.gen.ts` 已同步更新，验证记录见 `../docs/RELEASE_V0_5.md` §3。详细记录见 `../archive/report/2026-11-26/v0_5_implementation_report.md` 与 `../docs/RELEASE_V0_5.md`。

---

## 4. V1.0 任务书：工作台总览首页、安全门禁与正式发布（`R0–R4`）

### 4.1 版本目标与边界
- **必做**：登录态训练总览首页 `/`（及高质感品牌登录门户 `/login`）、全局 `Ctrl/Cmd + K` 命令面板、防滥用配额与 XSS 审查、数据库/对象存储最小权限账号拆分、PostgreSQL + 对象存储联合备份恢复演练、全站性能预算达标与 `docs/RELEASE_V1_0.md` 签收。

### 4.2 子任务拆解
- **`R0` 品牌登录门户与训练总览首页 `/` + 命令面板（已完成）**：
  - 未登录入口 `/login` 全站拦截回跳；登录后 `/` 呈现个人训练总览（继续上次未完草稿、推荐题单、近期提交动态、全站判题吞吐脉搏 `GET /api/v1/stats/judge-activity`）；
  - 全局 `Ctrl/Cmd + K` 快速搜题、跳转页面、切换主题（后台入口按角色隔离）；
  - CI 构建自动断言常规页首屏核心 JS gzip `≤ 250 KiB`（实测最重常规页 `158.5 KiB`）。详见 `../archive/report/2026-11-26/v1_0_r0_report.md`。
- **`R1` 防滥用配额与内容安全审查（已完成）**：
  - 限制单用户并发在途提交上限（`SUBMIT_MAX_IN_FLIGHT=3`）与 UTC 自然日配额（`SUBMIT_DAILY_QUOTA=200`），事务咨询锁防并发穿透，管理端重判不占用用户配额；
  - 对题面 Markdown、昵称、个人简介、邀请码备注与标签名执行前后端白名单清洗及危险协议拦截。详见 `../archive/report/2026-11-26/v1_0_r1_report.md`。
- **`R2` 最小权限拆分与沙箱红队复审（已完成）**：
  - 迁移 `00013` 与 `make db-init-roles` 拆分 `oj_migrator`（DDL）与 `oj_app` / `oj_worker`（最小表级 DML，Worker 对 `users`、`user_sessions`、`invitation_codes`、`audit_logs` 零权限）；
  - 收紧运行期 `ProcLimit=8`，完成网络禁出站、cgroup v2 内存/PID 炸弹、文件句柄与符号链接逃逸红队回归（`make verify-sandbox`）。详见 `../archive/report/2026-11-26/v1_0_r2_report.md`。
- **`R3` 联合备份恢复演练与监控告警（已完成）**：
  - 交付并实测 `scripts/backup-all.sh`、`scripts/restore-all.sh`、`apps/api/cmd/backup-tool` 与 `make backup-drill`（PostgreSQL + 对象存储跨介质 SHA-256 对账与篡改拒绝）及 `infra/monitoring/alerts.yaml`。详见 `../archive/report/2026-11-26/v1_0_r3_report.md`。
- **`R4` 性能基准、跨浏览器回归与 V1.0 签收（已完成）**：
  - 完成混合负载 + SSE 压测（题库/统计 `p95 < 10ms`）、Chromium/Firefox/WebKit 跨浏览器回归与 Core Web Vitals（`LCP ≤ 2.5s`、`INP ≤ 200ms`、`CLS ≤ 0.1`）实测，补齐生产编排/Nginx/CI 终审加固，输出 `../docs/RELEASE_V1_0.md` 并签收 `v1.0.0`。详见 `../archive/report/2026-11-26/v1_0_r4_report.md` 与 `../archive/report/2026-11-26/v1_0_final_acceptance_report.md`。

---

## 5. V1.1 比赛系统（Contest Engine）前置衔接清单

1. **赛题防泄露可见性枚举（V0.4 `G0`）**：普通用户题库、提交与自测接口统一强制过滤 `problems.visibility = 'PUBLIC'`，天然隔离 `CONTEST_ONLY` 赛题。
2. **提交归属列（V0.5 `H0`）**：`submissions` 预留 `contest_id UUID NULL`，V1.1 无需锁表迁移历史提交表。
3. **赛时最高优通道（V0.5 `H1`）**：Outbox 与消费调度器内置 `contest > realtime > rejudge` 三档优先级。
4. **榜单重算观察者（V0.5 `H2`）**：重判完成写回层预留观察者回调接口，供 V1.1 自动重算比赛罚时与封榜快照。
