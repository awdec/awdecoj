# Modern OJ

现代化在线判题系统。目标实现 **Demo V0.1**：题库 → 题目详情 → C++20 编辑 → 提交 → 真实沙箱判题 → 结果展示。当前 Demo V0.1 核心闭环已完成（D0–D4）：真实 PostgreSQL 题库、匿名会话、独立 Judge Worker + go-judge 判题、限流与 Playwright 验收均已落地。

- 当前阶段：**Demo V0.1 核心闭环完成**（2026-11-25），后续为生产隔离与发布前验收。
- 实施规格：[`modern_oj_demo_v0_1_spec.md`](./modern_oj_demo_v0_1_spec.md)
- 总体路线：[`modern_oj_roadmap_v1.md`](./modern_oj_roadmap_v1.md)
- 阶段状态与本地验收：[`docs/DEMO_V0_1.md`](./docs/DEMO_V0_1.md)

> 安全边界：Demo 默认仅限本地/受控环境。API 永不执行用户代码；Worker 只通过内网调用 go-judge；本地 go-judge 仅监听 `127.0.0.1:5050`。正式公开前必须完成独立隔离与安全评审。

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
- **Worker**：独立进程，原子认领任务、续租、调用 go-judge、写回真实 verdict 与资源统计。
- **PostgreSQL**：业务权威状态与任务队列；Redis 在 V0.1 中不启用。

## 技术栈

React 19 + TypeScript strict + Vite 8 · TanStack Router/Query · Tailwind CSS 4 + shadcn/ui 风格组件 · Motion · CodeMirror 6 · react-markdown + KaTeX · Go 1.27 + chi · PostgreSQL 18 + pgx + sqlc + goose · 独立 Go Judge Worker + go-judge v1.14 · Docker Compose · Vitest / Playwright / go test。

## 目录

```text
.
├── apps/
│   ├── api/                 # Go HTTP API（cmd/api、internal/httpserver、internal/config）
│   └── web/                 # React SPA（文件路由、组件、样式）
├── services/
│   └── judge-worker/        # Go Judge Worker（认领、续租、go-judge、verdict）
├── internal/                # 跨服务共享的版本、sqlc 生成代码
├── db/
│   ├── migrations/          # goose 迁移 + 8 道种子题与 56 个测试点
│   ├── queries/             # sqlc 查询（题库、提交、判题认领）
│   └── seed/                # 种子数据说明（实际由迁移写入）
├── infra/
│   ├── compose.yaml         # 本地 PostgreSQL
│   └── judge/               # go-judge 本地配置与安全约束
├── tests/
│   ├── e2e/                 # Playwright 端到端套件
│   └── judge-fixtures/      # AC/WA/CE/TLE/MLE/RE 诊断夹具
├── docs/DEMO_V0_1.md        # 阶段状态、验收记录与运行手册
├── scripts/dev.sh           # 一条命令启动数据库、迁移、go-judge、Worker、API 与 Web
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
- go-judge **v1.14.1**（本地开发二进制；见 [`infra/judge/README.md`](./infra/judge/README.md)）

```bash
# Node 24（任选其一）
nvm install 24 && nvm use 24

# pnpm
corepack enable
corepack prepare pnpm@12.23.0 --activate
# 或：npm install -g pnpm@12

# go-judge（本地开发）
mkdir -p "$HOME/.local/opt/go-judge" && cd "$HOME/.local/opt/go-judge"
curl -fsSLO https://github.com/criyle/go-judge/releases/download/v1.14.1/go-judge_1.14.1_linux_amd64.tar.gz
tar -xzf go-judge_1.14.1_linux_amd64.tar.gz
```

### 启动

```bash
make setup          # 安装前端依赖、下载 Go 模块
make dev            # PostgreSQL + 迁移 + go-judge + Worker + API + Web
```

打开 <http://127.0.0.1:5173>。页面右上角应显示 **API 正常**；提交代码后会经过真实编译与测试点运行。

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
  "version": "0.1.0-d4",
  "time": "2026-11-25T04:00:00Z"
}
```

`make dev` 会自动执行 `make migrate`（goose）并启动 go-judge/Worker；按 `Ctrl-C` 停止 Worker/API/Web，`make dev-down` 停止数据库。若未安装 go-judge，会跳过 Worker 并提示，提交将保持 PENDING。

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
| `make dev` | PostgreSQL + 迁移 + go-judge + Worker + API + Web |
| `make judge` / `make worker` | 单独启动 go-judge / Worker |
| `make verify-judge` | 提交 AC/WA/CE/TLE/MLE/RE 诊断夹具并断言 verdict |
| `make test-e2e` | 运行 Playwright 端到端套件（需完整 dev 环境） |
| `make verify-concurrency` | 10 个并发 AC 提交，验证不丢单 |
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
| D3 | 独立 Worker、go-judge、C++20 判题、任务恢复 | 已完成 |
| D4 | 限流、正式 Playwright、并发/恢复验证 | 已完成 |
| — | **Demo V0.1 核心闭环完成** | 生产隔离与安全评审仍待发布前完成 |

### 当前可用（D4）

- `/problems`：8 道真实数据库题目，服务端搜索、难度/标签筛选与分页。
- `/problems/:slug`：Markdown + KaTeX 题面、公开样例、限制；隐藏测试点不下发浏览器。
- CodeMirror 6：C++20 高亮、字号、明暗主题、按路由懒加载；草稿保存在本机。
- `POST /api/v1/submissions`：服务端校验源码大小/语言/题目可见性，写入 PostgreSQL，返回 `202 + UUID`。
- 匿名 HttpOnly 会话 Cookie；数据库只保存 SHA-256 摘要，提交只能由创建它的会话读取。
- **真实判题**：独立 Worker 原子认领任务、续租、调用 go-judge 编译 C++20、逐个运行测试点并写回 AC/WA/TLE/MLE/RE/CE/SE。
- `/submissions/:id`：短轮询真实状态、verdict、通过数、耗时、内存峰值；CE 展示截断后的编译日志。
- **提交限流**：按 IP（默认 30 次/分钟）与会话（默认 10 次/分钟）双维度限制，超限返回 `429 + Retry-After`。- 正式 Playwright 套件覆盖题库筛选、草稿、AC/CE、会话隔离与移动端；`make test-e2e` 运行。
- 并发验收：`make verify-concurrency` 提交 10 个并发 AC，全部完成且不丢单。
- 重启恢复：API 重启后会话与数据保留；Worker 停止期间的提交在 Worker 启动后完成。
- 诊断夹具 `make verify-judge` 可验证全部 verdict；过期租约自动重试，重试耗尽标记 SE。

> Demo V0.1 的核心闭环已完成。当前 go-judge 为本地开发运行方式，生产隔离、HTTPS/Compose 拓扑与安全评审仍需在公开部署前完成。

## 质量门禁

```bash
make check
```

包含：

- Web：ESLint、Prettier check、`tsc --noEmit`、Vitest、Vite 生产构建
- Go：`go vet ./...`、`go test ./...`、构建 API 与 Worker
- 判题集成：`make verify-judge`（需完整 dev 环境）断言 AC/WA/CE/TLE/MLE/RE
- 端到端：`make test-e2e`（Playwright）覆盖真实 AC/CE、草稿、会话隔离与移动端
- 并发：`make verify-concurrency` 验证 10 个并发提交全部完成
- CI：`.github/workflows/ci.yml` 在 push/PR 时执行 Web/Go/Compose 检查

## 常见问题

- **`docker compose up` 拉取镜像失败**：Docker daemon 不继承终端里的 `HTTP_PROXY`/`HTTPS_PROXY`。请为 Docker 配置代理，或预先加载 `postgres:18-alpine`。
- **`pnpm` 报 Node 版本不满足**：确认 `node --version` 为 24+；使用 nvm 时执行 `nvm use`（仓库提供 `.nvmrc`）。
- **端口被占用**：Web 5173、API 8080、PostgreSQL 5432。可修改 `.env` 中的 `POSTGRES_PORT`；Vite/API 端口需同步修改 `vite.config.ts` 与 `API_ADDR`。
- **页面显示“API 离线”**：确认 `make dev` 的 API 进程已启动，并直接访问 <http://127.0.0.1:8080/api/v1/healthz> 排查。
- **Playwright 没有浏览器**：运行 `pnpm --dir apps/web exec playwright install chromium`；本机也可使用系统 Chromium：
  `PLAYWRIGHT_CHROMIUM_PATH=/snap/bin/chromium make test-e2e`。
- **提交返回 429**：触发了 IP/会话限流（默认 30/10 次每分钟）；等待 `Retry-After` 指定的秒数，或调整 `.env` 中的 `SUBMIT_RATE_*`。
- **停止后仍有残留进程**：`scripts/dev.sh` 会递归清理 API/Web/Worker/go-judge 子进程；若手动启动过服务，请按端口查找并结束。

## 文档

- [Demo V0.1 实施规格](./modern_oj_demo_v0_1_spec.md)：范围、数据模型、API、判题协议、验收标准
- [总体路线图 V1.0](./modern_oj_roadmap_v1.md)：长期架构、M0–M6、安全与性能门槛
- [阶段状态与验收](./docs/DEMO_V0_1.md)：已完成项、实测记录、已知缺口
- [AI Agent 约定](./AGENTS.md)：目录所有权、禁止项、完成定义

## 许可

尚未确定许可证。在明确之前，默认保留所有权利。
