# Modern OJ

现代化在线判题系统（**V1.0.6 正式版**），完整打通 **登录门禁 → 训练总览与命令面板 → 题库与在线自测 → 双语言真实沙箱判题 → 分级队列与 SSE 实时推送 → 可视化出题与批量重判 → 个人统计与生产灾备** 全链路。

- 当前基线：**V1.0.6（`v1.0.6`）**；V1.0（R0–R4，`v1.0.0`）已完成验收；**V1.1 ICPC 比赛系统暂停**。
- V1.0 发行与运维手册：[`RELEASE_V1_0.md`](./docs/RELEASE_V1_0.md) · [`v1_0_implementation_plan.md`](./ToDoList/2026-11-26/v1_0_implementation_plan.md)
- V1.0.6 发布与 Stable 验收：[`RELEASE_V1_0_6.md`](./docs/RELEASE_V1_0_6.md) · [`v1_0_6_stable_verification.md`](./report/2026-12-22/v1_0_6_stable_verification.md)
- V1.0.5 发布与 Stable 验收：[`RELEASE_V1_0_5.md`](./docs/RELEASE_V1_0_5.md) · [`v1_0_5_stable_verification.md`](./report/2026-12-22/v1_0_5_stable_verification.md)
- V1.0.4 发布与 Stable 验收：[`RELEASE_V1_0_4.md`](./docs/RELEASE_V1_0_4.md) · [`v1_0_4_stable_verification.md`](./report/2026-12-22/v1_0_4_stable_verification.md)
- V1.0.3 发布与 Stable 验收：[`RELEASE_V1_0_3.md`](./docs/RELEASE_V1_0_3.md) · [`v1_0_3_stable_verification.md`](./report/2026-12-22/v1_0_3_stable_verification.md)
- V1.0.2 私有题面图片与运行规则：[`statement_images_review.md`](./report/2026-12-22/statement_images_review.md) · [双环境运行手册](./docs/runbooks/local-environments.md)
- V1.0.1 发布与 Stable 验收：[`RELEASE_V1_0_1.md`](./docs/RELEASE_V1_0_1.md) · [`v1_0_1_stable_verification.md`](./report/2026-12-22/v1_0_1_stable_verification.md)
- V1.0.1 修复范围与 Dev 验收：[`p0_workspace_plan.md`](./ToDoList/2026-12-22/p0_workspace_plan.md) · [`p0_workspace_review.md`](./report/2026-12-22/p0_workspace_review.md)
- V0.5 规格与验收：[`modern_oj_v0_3_to_v1_0_plan.md`](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`RELEASE_V0_5.md`](./docs/RELEASE_V0_5.md) · [`ADR-0002`](./docs/adr/0002-tiered-streams-and-rejudge.md)
- V0.4 规格与验收：[`modern_oj_v0_3_to_v1_0_plan.md`](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`RELEASE_V0_4.md`](./docs/RELEASE_V0_4.md)
- V0.3 规格与验收：[`modern_oj_v0_3_to_v1_0_plan.md`](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`RELEASE_V0_3.md`](./docs/RELEASE_V0_3.md)
- V0.2 规格与验收：[`modern_oj_v0_2_spec.md`](./ToDoList/modern_oj_v0_2_spec.md) · [`RELEASE_V0_2.md`](./docs/RELEASE_V0_2.md) · [`ADR-0001`](./docs/adr/0001-queue-and-realtime-in-v0-2.md)
- V0.1 规格与记录：[`modern_oj_demo_v0_1_spec.md`](./ToDoList/modern_oj_demo_v0_1_spec.md) · [`DEMO_V0_1.md`](./docs/DEMO_V0_1.md)
- 总体路线：[`modern_oj_roadmap_v1.md`](./ToDoList/modern_oj_roadmap_v1.md)

> 安全边界：API 进程永不执行用户代码；Judge Worker 仅通过内网与 `JUDGE_TOKEN` 调用 `go-judge`；生产部署必须按 [`RELEASE_V1_0.md`](./docs/RELEASE_V1_0.md) 与 [`judge-threat-model-and-hardening.md`](./docs/runbooks/judge-threat-model-and-hardening.md) 采用双节点隔离拓扑与三角色数据库最小权限账号。

## 核心能力（V1.0.6）

- **V1.0.6 标签、编辑器与提交记录**：标签按来源/年份/算法以黄/蓝/绿区分，ECNU 当前题面保留年份与来源标签且无「题目来源」；题库移除重复筛选芯片和页码文字。编辑器增加竞赛补全、Ctrl/⌘+S 的 WASM 格式化与草稿保存及浏览器本机自定义模板。提交记录改为九列对齐表格，新增提交用户列、详情标识和忽略大小写的精确用户名搜索。
- **V1.0.5 题库 UI 与分级配额**：题库列表改为内联自适应题号胶囊 + 左侧三态圆圈标识（未尝试虚线空圆 / 尝试中琥珀黄半满圆 / 已通过翠绿对勾）并去掉重复状态文案；移除做题页分栏提示小字；每日提交配额按角色分级（普通用户 `200` / 出题人 `500` / 管理员 `2000`）。
- **V1.0.4 做题页体验**：桌面端工作区占满页头以下区域，整页不滚动；左侧题面独立滚动，右侧编辑器与上方时空限制从分隔条起固定；极矮视口仅编辑器区域滚动，移动端 Tab 布局不变。
- **V1.0.3 做题页体验**：桌面端编辑器列吸附在页头下方，题面随页面滚动；矮视口下代码区自适应并保持提交按钮可见，移动端 Tab 布局不变。
- **V1.0.2 私有题面图片**：出题 Markdown 插图与粘贴上传、PNG/JPEG 重编码及元数据清理、私有对象存储鉴权预览、公开题面按 slug 授权与备份摘要校验。
- **V1.0.1 修复与体验增强**：本机 Dev/Stable 会话与运行数据隔离、题库多标签交集筛选与动态分页、编辑器 Tab/状态栏、首页判题脉搏、题目与提交流程修复；提交和样例运行在写入时复核公开可见性，本机迁移与引导命令落实最小权限角色。
- **训练总览与全局命令面板（V1.0 R0）**：登录后首页 `/` 聚合个人解题统计、本机未完草稿续写、推荐题单、近期提交与近 24 小时全站判题吞吐脉搏；`Ctrl/Cmd + K` 全局搜题、跳页与切换主题；常规页首屏核心 JS 严格守住 `≤ 250 KiB gzip` 门禁。
- **账号、防滥用与内容安全（V0.3 + V1.0 R1）**：全站登录门禁、邀请码原子核销注册、Argon2id 口令哈希、30 天可吊销会话、CSRF 防护、认证与提交 Redis 限流、单用户并发在途上限（`SUBMIT_MAX_IN_FLIGHT=3`）与 UTC 日配额（`SUBMIT_DAILY_QUOTA=200`）、前后端 HTML/Markdown 白名单清洗。
- **个人中心与 RBAC 审计（V0.3）**：`/users/$username` 个人资料、修改密码、吊销其他设备会话、AC 统计、语言分布、365 天提交热力图；`user` / `problem_setter` / `admin` 角色守卫与 `audit_logs` 留痕。
- **私有对象存储与可视化出题后台（V0.4）**：`file://` 与 S3/MinIO 双驱动私有测试包、ZIP 安全解析（防路径穿越/符号链接/压缩炸弹）、题目与测试集不可变版本、Worker 本地 `0700` CAS 缓存、`/admin/problems` 双栏预览工作台与 `go-judge` 标程一键验题。
- **分级队列、重判中心与浮点比较器（V0.5）**：Transactional Outbox + Redis Streams 三级优先级调度（`contest > realtime > rejudge`，Redis 故障自动回退 DB 扫描）、单条/整题批量重判与取消、`judge_attempts` 历次评测对比抽屉、`standard` 与 `float_eps`（拦截 `NaN`/`Inf`）比较器、`/admin/rejudge` 与 `/admin/system` 运维监控。
- **真实沙箱判题与生产灾备（V0.1–V0.2 + V1.0 R2/R3）**：C++20 / Python 3 真实沙箱编译运行（AC/WA/TLE/MLE/RE/OLE/CE/SE + 脱敏单点明细）、在线样例自测、SSE 实时流与短轮询降级；PostgreSQL `oj_migrator` / `oj_app` / `oj_worker` 最小权限拆分、`ProcLimit=8` 沙箱红队套件、PostgreSQL + 对象存储跨介质 SHA-256 备份恢复演练与 Prometheus 告警规则。

## 架构

```mermaid
flowchart LR
  U[浏览器 React 19 SPA] -->|HTTPS REST /api/v1| N[Nginx / Vite Proxy]
  U -->|SSE + 轮询降级| N
  N --> API[Go API · chi]
  API -->|oj_app| DB[(PostgreSQL 18)]
  API -->|Outbox Relay / 限流| R[(Redis 7 Streams & Pub/Sub)]
  API -->|上传测试包 / 读取公开样例| OBJ[(私有对象存储 S3 / file)]
  W[独立 Judge Worker] -->|XREADGROUP 分级消费 / PubSub| R
  W -->|oj_worker SKIP LOCKED + 租约| DB
  W -->|下载并 CAS 缓存测试集| OBJ
  W -->|内网 HTTP + JUDGE_TOKEN| J[独立节点 go-judge 沙箱]
```

## 技术栈

React 19 + TypeScript strict + Vite 8 · TanStack Router/Query · Tailwind CSS 4 + shadcn/ui 风格组件 · Motion · CodeMirror 6 · react-markdown + KaTeX · Go 1.27 + chi · PostgreSQL 18 + pgx + sqlc + goose · Redis 7（Streams + Pub/Sub）· S3/MinIO 兼容对象存储 · 独立 Go Judge Worker + go-judge v1.14.1 · Docker Compose · Vitest / Playwright（Chromium · Firefox · WebKit）/ go test / k6。

## 快速开始

### 依赖

- 原生 Ubuntu Linux（具备完整 cgroup v2 与 seccomp 内核支持）
- Docker Engine 24+ 与 Compose v2，当前用户可执行 `docker compose`
- Go **1.27+**
- Node.js **24+**（见 `.nvmrc`）与 pnpm **12+**
- g++ **11.4+**（固定路径 `/usr/bin/g++`）与 Python 3
- go-judge **v1.14.1**（见 [`infra/judge/README.md`](./infra/judge/README.md)）

```bash
# Ubuntu：C++20 编译器与 Python 3
sudo apt update && sudo apt install -y build-essential python3 nginx

# Node 24 与 pnpm
nvm install 24 && nvm use 24
corepack enable
corepack prepare pnpm@12.23.0 --activate
```

### 本机双环境

在 Ubuntu 普通用户终端进入开发仓库，确认 Docker 和用户级 systemd 可用。首次初始化仍以本地标签 `v1.0.0` 为引导基线，并需要仓库父目录和 Git 元数据写权限；既有环境可发布到 `v1.0.6`。详见 [双环境运行手册](docs/runbooks/local-environments.md)。

```bash
make env-doctor && make env-init
make stable-up
make dev
make env-status
```

- [Stable](http://127.0.0.1:3000) 使用同级分离工作区 `myoj-stable`，新环境初始版本为 `v1.0.0`，当前可通过 `make stable-deploy VERSION=v1.0.6` 升级。管理员为 `admin`，初始随机口令保存在 `../myoj-runtime/stable/config/admin.password`。
- [Dev](http://127.0.0.1:5173) 使用当前工作区的 `develop` 分支和 Vite 热更新，开发管理员为 `admin` / `admin_dev_password`。
- 两套服务在后台运行。分别使用 `make stable-down` 和 `make dev-down` 关闭。旧版单环境保留为 `make legacy-dev` 和 `make legacy-down`，请勿与 Dev 同时运行。
- 双环境使用独立的新数据库。旧的 Compose 卷与 `.data` 不会自动导入。正式生产部署仍按 [V1.0 手册](docs/RELEASE_V1_0.md) 执行。

### 核心 API 概览

| 方法 | 路由 | 说明 |
|---|---|---|
| `POST` | `/api/v1/auth/register` · `/login` · `/logout` | 邀请码注册、登录与公开幂等登出 |
| `GET` / `PATCH` | `/api/v1/me` · `POST /api/v1/me/sessions/revoke-others` | 当前用户资料、改密与吊销其他会话 |
| `GET` | `/api/v1/users/:username/profile` | 个人主页、统计与 365 天热力图 |
| `GET` | `/api/v1/stats/judge-activity` | 近 24 小时按整点分桶判题吞吐与排队数 |
| `GET` | `/api/v1/problems` · `/api/v1/problems/:slug` | 登录态题库筛选分页、公开题面与样例 |
| `POST` | `/api/v1/problems/:slug/run-samples` | 公开样例或自定义短输入沙箱自测 |
| `POST` / `GET` | `/api/v1/submissions` · `/api/v1/submissions/:id` | 创建提交（含在途/日配额门禁）、列表与详情 |
| `GET` | `/api/v1/submissions/:id/events` | 提交状态 SSE 实时事件流 |
| `GET` / `POST` / `PUT` | `/api/v1/admin/problems/*` · `/admin/tags` | 出题草稿、ZIP 测试包上传、激活、标程验题与发布/归档 |
| `POST` / `GET` | `/api/v1/admin/submissions/:id/rejudge` · `/admin/problems/:id/rejudge` · `/admin/rejudge-batches` | 单条/整题重判、任务取消与历次评测留痕 |
| `GET` | `/api/v1/admin/system/queue-overview` | 三级队列积压、未发布 Outbox 与过期租约监控 |
| `GET` / `POST` / `PATCH` | `/api/v1/admin/invitations` · `/admin/users` | 邀请码管理与用户启停/角色分配 |
| `GET` | `/api/v1/healthz` · `/api/v1/readyz` | 存活与数据库就绪探针 |

完整契约以 [`contracts/openapi.yaml`](./contracts/openapi.yaml)（`1.0.6`）为准。

### 常用命令

| 命令 | 作用 |
|---|---|
| `make setup` | 安装 Web 依赖、下载 Go 模块 |
| `make dev` | 启动完整本地开发环境 |
| `make check` | 全量契约、ESLint、Prettier、TS、Vitest、Go vet/test、Web 构建、首屏体积预算与 6 个 Go 二进制编译 |
| `make test-db` | PostgreSQL 实库事务、多 Worker 竞争、配额锁与最小权限角色测试（`-race`） |
| `make verify-judge` | 双语言 21 组真实沙箱夹具验收（`standard` 16 组 + `float_eps` 5 组） |
| `make verify-concurrency` | 10 并发 AC 提交验收（含在途配额 429 退避收敛） |
| `make verify-rejudge` | 整题重判积压期间实时提交低延迟准出验收 |
| `make verify-sandbox` | `go-judge` 生产编排核查与网络/内存/PID/FD/Symlink 红队回归 |
| `make db-init-roles` | 幂等初始化 PostgreSQL `oj_migrator` / `oj_app` / `oj_worker` 三角色 |
| `make backup-drill` | PostgreSQL + 对象存储全量备份、空库恢复、清库重恢复与篡改拒绝演练 |
| `make test-e2e` | Playwright 三浏览器（Chromium / Firefox / WebKit）端到端与 Core Web Vitals 验收 |
| `make migrate` / `make migrate-status` | 应用 goose 迁移并幂等归档测试集 / 查看迁移状态 |
| `make contract-gen` / `make contract-check` | 生成或校验 OpenAPI 前端契约类型 |

## 版本里程碑状态

| 版本 | 代号 | 内容 | 状态 |
|---|---|---|---|
| **V0.1** | `D0–D4` | 最小真实 C++20 判题闭环 | 已完成（[`DEMO_V0_1.md`](./docs/DEMO_V0_1.md)） |
| **V0.2** | `E0–E4` | Python 3、单点明细、提交历史、在线自测、SSE、Redis 与双节点生产拓扑 | 已完成（[`RELEASE_V0_2.md`](./docs/RELEASE_V0_2.md)） |
| **V0.3** | `F0–F4` | 全站登录门禁、邀请码注册、可吊销会话、RBAC、审计与个人主页 | 已完成（[`RELEASE_V0_3.md`](./docs/RELEASE_V0_3.md)） |
| **V0.4** | `G0–G4` | 私有对象存储、题目/测试集不可变版本、ZIP 安全上传、CAS 缓存与出题后台 | 已完成（[`RELEASE_V0_4.md`](./docs/RELEASE_V0_4.md)） |
| **V0.5** | `H0–H4` | Outbox + Redis Streams 分级队列、单条/整题重判、`judge_attempts` 与 `float_eps` | 已完成（[`RELEASE_V0_5.md`](./docs/RELEASE_V0_5.md)） |
| **V1.0** | `R0–R4` | 训练总览首页、命令面板、配额与 XSS 防护、最小权限与红队、联合灾备与正式签收 | **已完成（[`RELEASE_V1_0.md`](./docs/RELEASE_V1_0.md)）** |
| **V1.0.1** | `P0` | 双环境隔离、多标签题库与页面体验修复、写入可见性加固、本机最小权限发布 | 已完成（[`RELEASE_V1_0_1.md`](./docs/RELEASE_V1_0_1.md)） |
| **V1.0.2** | 补丁 | 私有题面图片上传、鉴权预览与备份摘要校验 | 已完成（`v1.0.2`） |
| **V1.0.3** | 补丁 | 做题页编辑器列吸附、题面滚动与矮视口提交按钮可见性 | 已完成（[`RELEASE_V1_0_3.md`](./docs/RELEASE_V1_0_3.md)） |
| **V1.0.4** | 补丁 | 做题页整页不滚动、左栏题面独立滚动、右栏编辑器与时空限制固定 | 已完成（[`RELEASE_V1_0_4.md`](./docs/RELEASE_V1_0_4.md)） |
| **V1.0.5** | 补丁 | 题库内联题号胶囊与三态圆圈、移除做题页分栏提示、角色分级每日提交配额 | 已完成（[`RELEASE_V1_0_5.md`](./docs/RELEASE_V1_0_5.md)） |
| **V1.0.6** | 补丁 | 标签三分类配色、编辑器补全/格式化/模板、题库筛选精简、提交九列对齐与用户名搜索 | **当前基线（[`RELEASE_V1_0_6.md`](./docs/RELEASE_V1_0_6.md)）** |
| **V1.1** | 后续 | ICPC 比赛系统与封榜榜单（数据列与队列优先级钩子已就绪） | 暂停 |

## 运维与架构文档

- [V1.0.6 发布验收记录](./docs/RELEASE_V1_0_6.md)
- [V1.0.5 发布验收记录](./docs/RELEASE_V1_0_5.md)
- [V1.0.4 发布验收记录](./docs/RELEASE_V1_0_4.md)
- [V1.0.3 发布验收记录](./docs/RELEASE_V1_0_3.md)
- [V1.0.1 发布验收记录](./docs/RELEASE_V1_0_1.md)
- [V1.0 发布验收与运维交付手册](./docs/RELEASE_V1_0.md)
- [判题威胁模型与原生 Ubuntu 加固清单](./docs/runbooks/judge-threat-model-and-hardening.md)
- [PostgreSQL + 对象存储联合备份恢复与迁移回滚手册](./docs/runbooks/backup-restore-and-rollback.md)
- [ADR-0001：V0.2 队列与实时推送选型](./docs/adr/0001-queue-and-realtime-in-v0-2.md)
- [ADR-0002：V0.5 分级 Redis Streams 与重判一致性](./docs/adr/0002-tiered-streams-and-rejudge.md)
- [AI Agent 协作约定](./AGENTS.md)

## 许可

尚未确定开源许可证。在明确之前，默认保留所有权利。
