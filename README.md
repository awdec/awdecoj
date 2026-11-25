# Modern OJ

现代化在线判题系统。目标实现 **Demo V0.1**：题库 → 题目详情 → C++20 编辑 → 提交 → 真实沙箱判题 → 结果展示。当前 D2 已完成真实 PostgreSQL 题库、匿名会话与提交持久化；判题 Worker 与 go-judge 将在 D3 接入，不会用假 verdict 冒充真实结果。

- 当前阶段：**D2 真实 API 与数据库已完成**（2026-11-25），下一步 D3 真实判题。
- 实施规格：[`modern_oj_demo_v0_1_spec.md`](./modern_oj_demo_v0_1_spec.md)
- 总体路线：[`modern_oj_roadmap_v1.md`](./modern_oj_roadmap_v1.md)
- 阶段状态与本地验收：[`docs/DEMO_V0_1.md`](./docs/DEMO_V0_1.md)

> 安全边界：Demo 默认仅限本地/受控环境。API 永不执行用户代码；go-judge 只在 D3 以受限方式接入，绝不暴露公网。正式公开前必须完成独立隔离与安全评审。

## V0.1 范围

**要做（P0）**

1. 公开题库：编号、名称、难度、标签、搜索/筛选、分页
2. 题目详情：Markdown、KaTeX、输入输出格式、样例、限制
3. CodeMirror 6 编辑器：C++20、字号、明暗主题、本地草稿
4. 提交：服务器校验并持久化，立即返回 `202 + submissionId`
5. 真实判题：隔离编译 C++20，逐测试点运行并聚合 verdict
6. 结果：PENDING/JUDGING/FINISHED，AC/WA/TLE/MLE/RE/CE/SE，通过数、耗时、内存
7. 数据：8 道种子题，公开样例 + 隐藏测试点
8. 匿名会话：无需登录，只能读取本会话创建的提交

**刻意不做**：登录注册、个人主页、题解/讨论、比赛、Rating、后台、多语言、SPJ、交互题、SSE/WebSocket、Redis、S3、Kubernetes。

**V0.1 阶段性简化**（不改变长期架构）：

| 路线图 V1 | Demo V0.1 |
|---|---|
| Redis Streams + Outbox | PostgreSQL `FOR UPDATE SKIP LOCKED` + 租约 |
| SSE 推送 | 前端短轮询 |
| 账号体系 | 匿名 HttpOnly Cookie + 哈希入库 |

## 架构

```mermaid
flowchart LR
  U[浏览器 React SPA] -->|REST /api/v1| API[Go API · chi]
  U -.->|短轮询 GET submission| API
  API --> DB[(PostgreSQL)]
  W[独立 Judge Worker] -->|SKIP LOCKED 认领| DB
  W -->|内网 HTTP| J[go-judge 沙箱]
  J -->|编译与执行结果| W
  W -->|verdict / 资源统计| DB
```

- **Web**：只做展示、交互、草稿与 API 缓存，接触不到隐藏测试数据。
- **API**：鉴权、题库、提交、限流；只写任务，不编译、不运行用户代码。
- **Worker**：独立进程，原子认领任务、调用 go-judge、写回结果；D3 实现。
- **PostgreSQL**：业务权威状态与任务队列；Redis 在 V0.1 中不启用。

## 技术栈

React 19 + TypeScript strict + Vite 8 · TanStack Router/Query · Tailwind CSS 4 + shadcn/ui 风格组件 · Motion · CodeMirror 6 · react-markdown + KaTeX · Go 1.27 + chi · PostgreSQL 18 + pgx + sqlc + goose · 独立 Go Judge Worker + go-judge（D3）· Docker Compose · Vitest / Playwright / go test。

## 目录

```text
.
├── apps/
│   ├── api/                 # Go HTTP API（cmd/api、internal/httpserver、internal/config）
│   └── web/                 # React SPA（文件路由、组件、样式）
├── services/
│   └── judge-worker/        # Go Judge Worker（D0 骨架，D3 实装）
├── internal/                # 跨服务共享的版本等内部包
├── db/
│   ├── migrations/          # goose 迁移 + 8 道种子题与 56 个测试点
│   ├── queries/             # sqlc 查询
│   └── seed/                # 种子数据说明（实际由 00002_seed.sql 写入）
├── infra/
│   ├── compose.yaml         # 本地 PostgreSQL
│   └── judge/               # go-judge 安全约束与接入（D3）
├── tests/
│   ├── e2e/                 # Playwright（D4）
│   └── judge-fixtures/      # AC/WA/TLE/... 诊断夹具（D3）
├── docs/DEMO_V0_1.md        # 阶段状态、验收记录与运行手册
├── scripts/dev.sh           # 一条命令启动数据库、迁移、API 与 Web
├── sqlc.yaml
├── Makefile
└── go.mod                   # 单 Go module（API + Worker + migrations）
```

## 快速开始

### 依赖

- Linux 或 Windows 11 + WSL2 Ubuntu（不要把项目放在 `/mnt/c/...`）
- Docker Engine 24+ 与 Compose v2，当前用户可执行 `docker compose`
- Go **1.27+**
- Node.js **24+**（见 `.nvmrc`）与 pnpm **12+**

```bash
# Node 24（任选其一）
nvm install 24 && nvm use 24

# pnpm
corepack enable
corepack prepare pnpm@12.23.0 --activate
# 或：npm install -g pnpm@12
```

### 启动

```bash
make setup          # 安装前端依赖、下载 Go 模块
make dev            # 启动 PostgreSQL、执行迁移、API 与 Web
```

打开 <http://127.0.0.1:5173>。页面右上角应显示 **API 正常**。

```bash
# 服务存活与数据库就绪
curl -fsS http://127.0.0.1:8080/api/v1/healthz
curl -fsS http://127.0.0.1:8080/api/v1/readyz
# 经 Vite 代理访问（前端实际使用的路径）
curl -fsS http://127.0.0.1:5173/api/v1/problems?page=1&pageSize=6
```

预期响应：

```json
{
  "status": "ok",
  "service": "modern-oj-api",
  "version": "0.1.0-d2",
  "time": "2026-11-25T04:00:00Z"
}
```

`make dev` 会自动执行 `make migrate`（goose），并保留 PostgreSQL 容器；按 `Ctrl-C` 停止 API 与 Web，`make dev-down` 停止数据库。

### API

| 方法 | 路由 | 说明 |
|---|---|---|
| `GET` | `/api/v1/problems?page=1&pageSize=6&q=&difficulty=&tag=` | 分页题库、筛选、标签与难度统计 |
| `GET` | `/api/v1/problems/:slug` | 题面、标签、限制与公开样例 |
| `POST` | `/api/v1/submissions` | 校验并持久化代码，返回 `202 + submissionId` |
| `GET` | `/api/v1/submissions/:id` | 仅创建会话可读；短轮询状态 |
| `GET` | `/api/v1/healthz` | 进程存活 |
| `GET` | `/api/v1/readyz` | 数据库连通性 |

### 配置

所有开发默认值开箱即用，无需 `.env`。需要覆盖时：

```bash
cp .env.example .env
```

`make` 会加载 `.env` 并导出给子进程，Compose 也会读取它。环境变量说明见 `.env.example`。

### 常用命令

| 命令 | 作用 |
|---|---|
| `make setup` | 安装 Web 依赖、下载 Go 模块 |
| `make dev` | PostgreSQL + 迁移 + API + Web 一条命令启动 |
| `make dev-db` / `make dev-api` / `make dev-web` | 单独启动某一项 |
| `make migrate` | 应用 goose 迁移与 8 道种子题 |
| `make migrate-status` | 查看迁移状态 |
| `make check` | 前端 lint/format/typecheck/test/build + Go vet/test |
| `make build` | 构建 Web 与 `bin/api`、`bin/judge-worker` |
| `make format` | Prettier + `go fmt` |
| `make dev-down` | 停止本地依赖容器 |
| `make db-logs` | 查看 PostgreSQL 日志 |

### 端口

| 服务 | 地址 |
|---|---|
| Web (Vite) | <http://127.0.0.1:5173> |
| API | <http://127.0.0.1:8080> |
| PostgreSQL | `127.0.0.1:5432`（仅绑定回环） |

## 当前状态

| 阶段 | 内容 | 状态 |
|---|---|---|
| D0 | Monorepo、Web/API/Worker 骨架、Compose、CI、健康检查 | 已完成 |
| D1 | 设计系统、题库、题目页、CodeMirror、草稿 | 已完成 |
| D2 | 迁移、种子数据、真实题库/提交 API、匿名会话、前端接入 | 已完成 |
| D3 | go-judge、C++20 判题、任务恢复 | 下一步 |
| D4 | 轮询、结果页、限流、E2E、发布验证 | 未开始 |

### 当前可用（D2）

- `/problems`：8 道真实数据库题目，服务端搜索、难度/标签筛选与分页；公开样例来自 API。
- `/problems/:slug`：Markdown + KaTeX 题面、公开样例、限制条件；隐藏测试点不会下发浏览器。
- CodeMirror 6：C++20 高亮、字号、明暗主题、按路由懒加载；草稿保存在本机。
- `POST /api/v1/submissions`：服务端校验源码大小/语言/题目可见性，写入 PostgreSQL，返回 `202 + UUID`。
- 匿名 HttpOnly 会话 Cookie；数据库只保存 SHA-256 摘要，提交只能由创建它的会话读取。
- `/submissions/:id`：读取真实提交并短轮询；D2 无 Worker，任务保持 `PENDING`，不显示假 verdict。
- `GET /api/v1/readyz` 检查数据库连通性。

> D2 只完成「提交持久化」。真实编译、测试点运行与 verdict 在 D3 由 Judge Worker + go-judge 产生。

## 质量门禁

```bash
make check
```

包含：

- Web：ESLint、Prettier check、`tsc --noEmit`、Vitest、Vite 生产构建
- Go：`go vet ./...`、`go test ./...`、构建 API 与 Worker
- CI：`.github/workflows/ci.yml` 在 push/PR 时执行同一组检查，并校验 Compose 配置

## 常见问题

- **`docker compose up` 拉取镜像失败**：Docker daemon 不继承终端里的 `HTTP_PROXY`/`HTTPS_PROXY`。请为 Docker 配置代理，或预先加载 `postgres:18-alpine`。
- **`pnpm` 报 Node 版本不满足**：确认 `node --version` 为 24+；使用 nvm 时执行 `nvm use`（仓库提供 `.nvmrc`）。
- **端口被占用**：Web 5173、API 8080、PostgreSQL 5432。可修改 `.env` 中的 `POSTGRES_PORT`；Vite/API 端口需同步修改 `vite.config.ts` 与 `API_ADDR`。
- **页面显示“API 离线”**：确认 `make dev` 的 API 进程已启动，并直接访问 <http://127.0.0.1:8080/api/v1/healthz> 排查。
- **停止后仍有残留进程**：`scripts/dev.sh` 会递归清理 API/Web 子进程；若手动启动过服务，请按端口查找并结束。

## 文档

- [Demo V0.1 实施规格](./modern_oj_demo_v0_1_spec.md)：范围、数据模型、API、判题协议、验收标准
- [总体路线图 V1.0](./modern_oj_roadmap_v1.md)：长期架构、M0–M6、安全与性能门槛
- [阶段状态与验收](./docs/DEMO_V0_1.md)：已完成项、实测记录、已知缺口
- [AI Agent 约定](./AGENTS.md)：目录所有权、禁止项、完成定义

## 许可

尚未确定许可证。在明确之前，默认保留所有权利。
