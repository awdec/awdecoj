# Modern OJ

现代化在线判题系统，已打通 **题库 → 登录 → 代码编辑 → 提交 → 真实沙箱判题 → SSE 状态推送 → 结果与个人统计** 完整链路。

- 当前基线：**V0.5（H0–H4）已完成验收**，下一阶段为 **V1.0（R0–R4）工作台总览首页、安全门禁与正式发布**。
- V0.5 规格与验收：[`modern_oj_v0_3_to_v1_0_plan.md`](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`RELEASE_V0_5.md`](./docs/RELEASE_V0_5.md) · [`ADR-0002`](./docs/adr/0002-tiered-streams-and-rejudge.md)
- V0.4 规格与验收：[`modern_oj_v0_3_to_v1_0_plan.md`](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`RELEASE_V0_4.md`](./docs/RELEASE_V0_4.md)
- V0.3 规格与验收：[`modern_oj_v0_3_to_v1_0_plan.md`](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`RELEASE_V0_3.md`](./docs/RELEASE_V0_3.md)
- V0.2 规格与验收：[`modern_oj_v0_2_spec.md`](./ToDoList/modern_oj_v0_2_spec.md) · [`RELEASE_V0_2.md`](./docs/RELEASE_V0_2.md) · [`ADR-0001`](./docs/adr/0001-queue-and-realtime-in-v0-2.md)
- V0.1 规格与记录：[`modern_oj_demo_v0_1_spec.md`](./ToDoList/modern_oj_demo_v0_1_spec.md) · [`DEMO_V0_1.md`](./docs/DEMO_V0_1.md)
- 总体路线：[`modern_oj_roadmap_v1.md`](./ToDoList/modern_oj_roadmap_v1.md)

> 安全边界：默认仅限本地/受控环境。API 永不执行用户代码；Worker 只通过内网调用 go-judge；本地 go-judge 仅监听 `127.0.0.1:5050`。正式公开前必须完成独立隔离与安全评审。

## 当前能力

- **账号与权限**：全站登录门禁、用户名/密码/邀请码注册、Argon2id 密码哈希、30 天可吊销会话、CSRF 防护、独立认证限流。
- **个人中心**：个人资料、修改密码、吊销其他设备会话、AC 统计、语言分布、365 天提交热力图与近期提交。
- **管理功能**：RBAC（`user` / `problem_setter` / `admin`）、邀请码与账号管理、审计日志、管理员全站提交视角。
- **题库与工作台**：8 道真实数据库题目，搜索、难度/标签筛选、分页与完成状态；Markdown + KaTeX 题面；桌面双栏与移动端 Tab。
- **编辑器**：CodeMirror 6，C++20 / Python 3 按语言懒加载，字号、明暗主题、快捷键、按用户/题目/语言隔离的本地草稿。
- **真实判题**：独立 Worker 原子认领、租约续期与故障恢复，通过 go-judge 编译运行，支持 AC/WA/TLE/MLE/RE/OLE/CE/SE 与脱敏测试点明细。
- **提交与自测**：提交历史、筛选、代码回填、公开样例与自定义短输入沙箱自测；SSE 实时状态推送，断连自动降级轮询。
- **基础设施**：PostgreSQL 权威状态、Redis 共享限流与事件广播、全链路 `X-Request-ID`、内网 Prometheus 指标、生产双层 Compose 拓扑。
- **V0.4（G0–G4）**：本地 `file://` 与 S3/MinIO 私有对象存储、题目/测试集不可变版本、`P1001`–`P1008` 56 点幂等归档、ZIP 安全解析、Worker CAS 缓存、`/admin/problems` 可视化出题工作台（Markdown+KaTeX 实时预览、拖拽上传、脱敏 manifest、公开发布/归档）与 `go-judge` 标程一键验题；公开端严格过滤 `PUBLIC` 题目且不泄露隐藏测试点。

历史匿名提交与自测已在 V0.3 迁移中统一归档至内置 `admin` 账号。

## 架构

```mermaid
flowchart LR
  U[浏览器 React SPA] -->|REST /api/v1| API[Go API · chi]
  U -->|SSE + 轮询降级| API
  API --> DB[(PostgreSQL)]
  API --> R[(Redis)]
  W[独立 Judge Worker] -->|SKIP LOCKED 认领| DB
  W -->|发布状态事件| R
  W -->|内网 HTTP| J[go-judge 沙箱]
  J -->|编译与执行结果| W
  W -->|verdict / 资源统计| DB
```

- **Web**：展示、交互、草稿与 API 缓存，接触不到隐藏测试数据。
- **API**：鉴权、题库、提交、自测、限流与管理接口；不编译、不运行用户代码。
- **Worker**：独立进程，认领任务、续租、调用 go-judge、写回真实 verdict 与资源统计。
- **PostgreSQL**：业务权威状态与当前任务认领队列；**Redis** 负责共享限流与 SSE 事件广播。

## 技术栈

React 19 + TypeScript strict + Vite 8 · TanStack Router/Query · Tailwind CSS 4 + shadcn/ui 风格组件 · Motion · CodeMirror 6 · react-markdown + KaTeX · Go 1.27 + chi · PostgreSQL 18 + pgx + sqlc + goose · Redis · 独立 Go Judge Worker + go-judge v1.14 · Docker Compose · Vitest / Playwright / go test。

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
sudo apt update && sudo apt install -y build-essential python3

# Node 24 与 pnpm
nvm install 24 && nvm use 24
corepack enable
corepack prepare pnpm@12.23.0 --activate
```

### 启动

```bash
make setup          # 安装前端依赖、下载 Go 模块
make dev            # PostgreSQL + Redis + 迁移 + go-judge + Worker + API + Web
```

打开 <http://127.0.0.1:5173>，未登录访问业务页会跳转至 `/login`。`make dev` 会幂等初始化开发态管理员与邀请码；也可手动执行：

```bash
make admin-bootstrap
```

生产或共享环境必须通过 `OJ_ADMIN_PASSWORD` 设置强口令，不得沿用开发默认口令。

```bash
curl -fsS http://127.0.0.1:8080/api/v1/healthz
curl -fsS http://127.0.0.1:8080/api/v1/readyz
```

健康检查当前返回版本 `0.4.0-g2`。按 `Ctrl-C` 停止 Worker/API/Web，`make dev-down` 停止数据库与 Redis。若未安装 go-judge，启动脚本会跳过 Worker，提交将保持 PENDING。

### 核心 API

| 方法 | 路由 | 说明 |
|---|---|---|
| `POST` | `/api/v1/auth/register` | 用户名、密码、邀请码注册，邮箱选填 |
| `POST` | `/api/v1/auth/login` / `/logout` | 登录与公开幂等登出 |
| `GET` / `PATCH` | `/api/v1/me` | 当前用户资料与账号设置 |
| `GET` | `/api/v1/problems` | 登录态题库分页、筛选与完成状态 |
| `GET` | `/api/v1/problems/:slug` | 题面、限制与公开样例 |
| `POST` | `/api/v1/problems/:slug/run-samples` | 公开样例或自定义短输入沙箱自测 |
| `POST` / `GET` | `/api/v1/submissions` | 创建提交、查询当前用户提交历史 |
| `GET` | `/api/v1/submissions/:id` | 提交详情、代码与脱敏测试点结果 |
| `GET` | `/api/v1/submissions/:id/events` | 提交状态 SSE 事件流 |
| `GET` | `/api/v1/users/:username/profile` | 个人主页与统计数据 |
| `GET` | `/api/v1/healthz` / `/readyz` | 存活与依赖就绪检查 |

完整契约以 [`contracts/openapi.yaml`](./contracts/openapi.yaml) 为准。

### 配置

所有开发默认值开箱即用，无需 `.env`。需要覆盖时：

```bash
cp .env.example .env
```

`make` 会加载 `.env` 并导出给子进程，Compose 也会读取它。环境变量说明见 `.env.example`。

对象存储默认使用 `OBJSTORE_DRIVER=file` 与 `OBJSTORE_FILE_ROOT=.data/objstore`，适合离线开发。S3/MinIO 部署需配置 `OBJSTORE_DRIVER=s3`、endpoint、region、bucket、凭据与 `OBJSTORE_S3_PATH_STYLE`；本地对象目录和凭据均不得提交。Worker CAS 默认位于 `.data/testset-cache`，容量默认 1 GiB，可通过 `WORKER_TESTSET_CACHE_DIR` 与 `WORKER_TESTSET_CACHE_MAX_BYTES` 调整。

### 常用命令

| 命令 | 作用 |
|---|---|
| `make setup` | 安装 Web 依赖、下载 Go 模块 |
| `make dev` | 启动完整本地开发环境 |
| `make judge` / `make worker` | 单独启动 go-judge / Worker |
| `make admin-bootstrap` | 初始化 admin 并签发开发邀请码 |
| `make verify-judge` | 双语言 16 个真实诊断夹具验收 |
| `make test-e2e` | 运行 Playwright 端到端套件 |
| `make verify-concurrency` | 10 个并发 AC 提交，验证不丢单 |
| `make test-db` | PostgreSQL 事务、并发与故障恢复测试 |
| `make dev-db` / `make dev-api` / `make dev-web` | 单独启动某一项 |
| `make migrate` / `make migrate-status` | 应用 goose 迁移并幂等归档测试集 / 查看迁移状态 |
| `make contract-gen` / `make contract-check` | 生成或校验 OpenAPI 前端类型 |
| `make check` | 全量 lint、格式、类型、测试与构建门禁 |
| `make build` | 构建 Web、API、Worker、admin-bootstrap 与 testset-archive |
| `make format` | Prettier + `go fmt` |
| `make dev-down` / `make db-logs` | 停止依赖容器 / 查看 PostgreSQL 日志 |

### 端口

| 服务 | 地址 |
|---|---|
| Web (Vite) | <http://127.0.0.1:5173> |
| API | <http://127.0.0.1:8080> |
| PostgreSQL | `127.0.0.1:5432` |
| Redis | `127.0.0.1:6379` |
| go-judge | `127.0.0.1:5050`（仅本机） |

## 版本状态

| 版本 | 内容 | 状态 |
|---|---|---|
| V0.1（D0–D4） | 最小真实 C++20 判题闭环 | 已完成 |
| V0.2（E0–E4） | Python 3、测试点明细、提交历史、自测、SSE、Redis 与生产拓扑 | 已完成 |
| V0.3（F0–F4） | 登录门禁、邀请码、会话、RBAC、审计与个人主页 | 已完成 |
| V0.4（G0–G4） | 私有对象存储、题目版本化、ZIP 上传、CAS 与出题后台 | G0–G2 已完成，G3 下一任务 |
| V0.5（H0–H4） | Outbox + Redis Streams、重判与 `float_eps` | 未开始 |
| V1.0（R0–R4） | 总览首页、命令面板、公网安全与正式发布 | 未开始 |

## 质量门禁

```bash
make check
make test-db
make verify-judge
make verify-concurrency
make test-e2e
```

- `make check` 覆盖 OpenAPI 类型一致性、Web ESLint/Prettier/TypeScript/Vitest/Vite 构建，以及 Go vet/test/build。
- 判题验收只接受真实 go-judge 执行结果，覆盖双语言 verdict、大产物、输出超限与 JSON 转义边界。
- Playwright 覆盖认证、权限、个人中心、题库、草稿、真实 AC/CE、SSE、跨账号隔离与移动端。
- CI 配置位于 `.github/workflows/ci.yml`。

## 常见问题

- **`docker compose up` 拉取镜像失败**：Docker daemon 不继承终端代理，请为 Docker 配置代理或预先加载所需镜像。
- **`pnpm` 报 Node 版本不满足**：确认 `node --version` 为 24+；使用 nvm 时执行 `nvm use`。
- **端口被占用**：检查 Web 5173、API 8080、PostgreSQL 5432、Redis 6379 与 go-judge 5050。
- **Playwright 没有浏览器**：运行 `pnpm --dir apps/web exec playwright install chromium`；也可设置 `PLAYWRIGHT_CHROMIUM_PATH=/snap/bin/chromium`。
- **接口返回 401**：先登录；健康检查与认证公开端点除外，V0.3 起业务 API 均要求登录。
- **提交返回 429**：触发了 IP/用户限流，等待 `Retry-After` 指定的秒数，或调整开发环境限流配置。

## 文档

- [V0.3–V1.0 小版本任务书](./ToDoList/modern_oj_v0_3_to_v1_0_plan.md)
- [V0.3 发布验收报告](./docs/RELEASE_V0_3.md)
- [总体路线图 V1.0](./ToDoList/modern_oj_roadmap_v1.md)
- [判题威胁模型与加固清单](./docs/runbooks/judge-threat-model-and-hardening.md)
- [备份恢复与回滚手册](./docs/runbooks/backup-restore-and-rollback.md)
- [AI Agent 约定](./AGENTS.md)

## 许可

尚未确定许可证。在明确之前，默认保留所有权利。
