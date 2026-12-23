# Modern OJ — Demo V0.1 实施规格

> **原位归档** · 以下为历史规格，版本与勾选状态仅代表当时记录。参见[当前任务](README.md)。

> 状态：已锁定 MVP 范围（建议方案）  
> 制定日期：2026-11-25  
> 上位文档：Modern OJ 总体架构路线图 V1.0  
> 核心原则：只实现**题库 → 题目详情 → 代码编辑 → 提交 → 真实沙箱判题 → 结果展示**，所有实现为后续完整 OJ 留出扩展点。

## 1. 产品目标与边界

**产品目标**：制作一个功能真实可用、视觉精致、开发环境可复现的最小在线判题站。它不是静态前端原型，也不是在浏览器里运行代码的模拟器。

### V0.1 必做（P0）

1. 公开题库：题目编号、名称、难度、标签、搜索/筛选。
2. 题目详情：Markdown 题面、KaTeX 公式、输入输出格式、样例、限制条件。
3. 在线编辑器：CodeMirror 6、C++20 高亮、字号、浅/深主题、草稿本地保存。
4. 提交：浏览器发送源代码，服务器完成验证、记录任务并立即返回 submission ID。
5. 真正判题：隔离沙箱编译 C++20，再按测试点运行、比对标准输出并聚合 verdict。
6. 结果：排队/判题中/完成状态、AC/WA/TLE/MLE/RE/CE/SE、通过测试点数、时间及内存峰值；CE 显示截断后的编译错误。
7. 测试题数据：6–10 道题、每题至少 1 个样例 + 多个隐藏测试点，覆盖基础输入、边界和性能场景。
8. 匿名会话：不需要登录即可提交，但只能查询本匿名会话创建的提交。

### V0.1 不做（P1/P2 以后）

账户登录/注册、用户主页、题解、讨论、比赛、Rating、积分、管理员 Web 后台、多语言编译矩阵、自定义 SPJ、交互题、Hack、全站搜索引擎优化、复杂 3D 动画、S3 对象存储、Redis Streams、SSE/WebSocket、Kubernetes。

**范围裁剪声明**：总路线中的 PostgreSQL、独立 Judge Worker、go-judge 继续沿用；本版用 PostgreSQL 任务认领取代 Redis Streams，采用短轮询取代 SSE，仅是阶段性简化，不是更换整体架构。

## 2. 确认技术栈

| 分类 | 技术 | 职责 |
|---|---|---|
| 前端基础 | React 19 + TypeScript + Vite | SPA 构建与交互 |
| 路由与数据 | TanStack Router + TanStack Query | 路由与 API 缓存、轮询 |
| 样式与组件 | Tailwind CSS 4 + shadcn/ui | 可定制设计系统 |
| 动画 | Motion | 轻量状态与页面过渡 |
| 编辑器 | CodeMirror 6 | 按路由懒加载的 C++20 编辑器 |
| 内容 | react-markdown + remark-math + rehype-katex | 安全题面与数学公式展示 |
| HTTP 后端 | Go + chi | REST API 与领域逻辑 |
| 数据层 | PostgreSQL + pgx + sqlc | 持久化、任务认领 |
| 数据库迁移 | goose | 可版本化 SQL migrations |
| 判题执行 | 独立 Go Judge Worker + go-judge | 沙箱编译、执行和结果归档 |
| 部署 | Docker Compose + Nginx（部署时） | 多服务启动与静态资源托管 |
| 测试 | Vitest + Playwright + go test | 功能和判题集成验收 |

生产环境的 go-judge 实例不得公开暴露；需要经隔离、加固、验证后才能接受公网不可信代码。开发与安全验证统一基于原生 Ubuntu / Linux 环境进行。

## 3. 用户体验和页面设计

### 3.1 页面路由

- `/problems` — 题库：顶部导航、搜索、难度筛选、题目卡片/表格、分页。
- `/problems/:slug` — 题目：左侧题面；右侧 CodeMirror 编辑器与结果面板；默认暗色，支持主题切换。
- `/submissions/:id` — 判题结果：当前会话提交详情，含判题状态、汇总资源数据、编译输出（如果有）。

在窄屏下题面/编辑器改为切换 Tab；桌面使用可拖拽或固定比例的双栏布局。最小版本使用固定双栏即可，暂不做拖拽容器。

### 3.2 UI 规范

- 基础外观：深灰/深蓝中性色 + 单一高亮色；清晰排版、分层卡片、柔和边框。
- shadcn/ui：Button、Input、Badge、Tabs、Table、Tooltip、Dialog、Skeleton。
- Motion：列表出现、状态切换、按钮反馈；无需全站粒子和 WebGL。
- 题目页核心操作（提交、查看结果）必须明确可见；动画不能阻塞输入。
- 尊重 `prefers-reduced-motion`；编辑器不在题库列表页加载。
- 题目页的源代码以 `localStorage` 按 `problemId + language` 保存。不要误把它当作可靠云端存储。

### 3.3 用户流程

```mermaid
flowchart LR
  A[进入题库] --> B[打开题目]
  B --> C[阅读题面和样例]
  C --> D[编辑 C++20 代码]
  D --> E[点击提交]
  E --> F[获得 submission ID]
  F --> G[轮询状态]
  G --> H[查看结果与编译信息]
```

## 4. 系统架构

```mermaid
flowchart TD
  U[浏览器 React + Vite] -->|REST API| API[Go API / chi]
  U -->|轮询 GET submission| API
  API --> DB[(PostgreSQL)]
  W[独立 Judge Worker] -->|认领 PENDING 任务| DB
  W -->|内网 HTTP| S[go-judge 沙箱]
  S -->|编译与执行结果| W
  W -->|落库 verdict/资源统计| DB
```

**设计重点**：API 完全不直接执行用户代码；Worker 与 API 是不同进程，方便后续独立部署与横向扩展。

## 5. 初版数据库模型

### 5.1 `problems`

- `id BIGSERIAL PRIMARY KEY`
- `slug TEXT UNIQUE NOT NULL`：如 `a-plus-b`
- `title TEXT NOT NULL`
- `difficulty TEXT NOT NULL`：`easy|medium|hard`
- `tags TEXT[] NOT NULL DEFAULT '{}'`
- `statement_md TEXT NOT NULL`
- `time_limit_ms INT NOT NULL`
- `memory_limit_mb INT NOT NULL`
- `published BOOLEAN NOT NULL DEFAULT TRUE`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`

### 5.2 `test_cases`

- `id BIGSERIAL PRIMARY KEY`
- `problem_id BIGINT NOT NULL REFERENCES problems(id)`
- `ordinal INT NOT NULL`
- `input_text TEXT NOT NULL`
- `expected_output_text TEXT NOT NULL`
- `is_sample BOOLEAN NOT NULL DEFAULT FALSE`
- `UNIQUE(problem_id, ordinal)`

仅适用于小型 Demo 测试数据；后续迁移到私有对象存储时保留测试点元数据和存储路径。**隐藏测试点的输入/输出绝不经公开 API 发送给前端**。

### 5.3 `submissions`

- `id UUID PRIMARY KEY`
- `problem_id BIGINT NOT NULL REFERENCES problems(id)`
- `language TEXT NOT NULL DEFAULT 'cpp20'`
- `source_code TEXT NOT NULL`
- `session_token_hash TEXT NOT NULL`
- `status TEXT NOT NULL`：`PENDING|JUDGING|FINISHED`
- `verdict TEXT`：`AC|WA|TLE|MLE|RE|CE|SE`
- `passed_count INT NOT NULL DEFAULT 0`
- `total_count INT NOT NULL DEFAULT 0`
- `time_ms INT`
- `memory_kb INT`
- `compile_log TEXT`
- `attempt_count INT NOT NULL DEFAULT 0`
- `claim_token UUID`
- `lease_until TIMESTAMPTZ`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `finished_at TIMESTAMPTZ`

索引：`(status, lease_until, created_at)`、`(session_token_hash, created_at DESC)`、`test_cases(problem_id, ordinal)`。

### 5.4 匿名会话

后端设置加密安全随机生成的 opaque session cookie（HttpOnly，SameSite=Lax，生产环境 Secure），数据库只存其不可逆摘要；无需账户表。提交读取与结果查询都验证会话归属。对请求实施 IP 与会话双维度的限流。

## 6. REST API 合约

| 方法 | 路由 | 功能 |
|---|---|---|
| `GET` | `/api/v1/problems?page=1&pageSize=20&q=&difficulty=` | 题库分页和筛选 |
| `GET` | `/api/v1/problems/:slug` | 题面、公开样例、限制 |
| `POST` | `/api/v1/submissions` | 代码提交；返回 `202 Accepted` 和 ID |
| `GET` | `/api/v1/submissions/:id` | 当前会话的判题状态和结果 |
| `GET` | `/api/v1/healthz` | 服务存活检查 |

### 示例：提交请求

```json
{
  "problemId": 1,
  "language": "cpp20",
  "sourceCode": "#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<'\\n';}"
}
```

响应（HTTP 202）：

```json
{
  "submissionId": "9f3d53a4-0ea1-4f98-a053-99bc1e1c688f",
  "status": "PENDING"
}
```

完成态示例：

```json
{
  "id": "9f3d53a4-0ea1-4f98-a053-99bc1e1c688f",
  "status": "FINISHED",
  "verdict": "AC",
  "passedCount": 12,
  "totalCount": 12,
  "timeMs": 34,
  "memoryKb": 3152,
  "compileLog": null
}
```

说明：公开返回仅含必要摘要，不泄露隐藏测试数据；编译器日志应去敏、截断、转义后展示。问题详情只返回 `is_sample=true` 的测试点内容。

## 7. 判题执行协议

### 7.1 任务生命周期

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> JUDGING: Worker 原子认领
  JUDGING --> FINISHED: 落库 AC/WA/TLE/MLE/RE/CE/SE
  JUDGING --> PENDING: 过期租约且可重试
  JUDGING --> FINISHED: 重试耗尽，SE
```

- Worker 使用 `SELECT ... FOR UPDATE SKIP LOCKED` 在短事务中认领任务，更新 `status=JUDGING`、`claim_token`、`lease_until`、`attempt_count` 后立刻提交。
- 编译/运行绝不在数据库事务内执行；处理期间需续租。
- 结果写回时使用 `WHERE id = ? AND claim_token = ? AND status = 'JUDGING'`，避免过期 Worker 覆盖新结果。
- 重启后可找回租约过期任务；最多重试 3 次，之后标记为系统错误；需记录可观察的错误日志。
- 首版单 Worker、单并发（可配置）；设计接口时不假定永远只有一个 Worker。

### 7.2 C++20 判题步骤

1. 验证题目已发布、源码大小在限制内（例如 ≤64 KiB）、语言为 `cpp20`。
2. Worker 通过受限的 go-judge 环境调用固定的 C++20 编译器及参数；编译器输出日志大小受限，编译有独立时间/内存限制。
3. 编译失败返回 CE，判题不再执行测试点。
4. 对全部测试点，逐个传入 stdin，运行程序并收集 stdout、CPU 用时和峰值内存。
5. 每个测试点限制运行时间、内存、进程数、输出大小，并禁用不必要的文件和网络访问。
6. 首版采用**按空白字符分词比较**（忽略无关空白）；不支持浮点误差 SPJ，因此题目库只选有唯一规范输出的整数/字符串题。
7. 全部通过为 AC；否则按导致失败的测试点返回对应判题结论，保存通过数量、时间、内存摘要。
8. 删除编译临时文件、沙箱缓存及任务中间数据。

默认建议：单测试点时间 1000–2000 ms、内存 256 MiB；编译阶段单独设置较宽松的资源上限。具体限制应由压测和原生 Linux 验证后调整。

### 7.3 安全必须项

- API **绝不**将用户代码传给本机 `exec.Command("sh", "-c", source)` 或其他未隔离 Shell 执行方式。
- go-judge 只向内部 Worker 暴露；禁止对公网直接开放其端口。
- 使用隔离的 Judge Host/VM，对 Worker 运行环境设资源配额、最小权限和网络隔离；特别注意官方快速启动示例可能包含 `--privileged`，不可照搬为公开生产环境方案。
- 输入体积、代码长度、编译时间、单测试点执行时间、输出字节数、并发和请求速率都需有限制。
- 不泄露私有测试数据、判题服务凭据、宿主机路径；所有输出在前端转义显示。
- **Demo 默认仅限本地/受控环境，不对公网开放不可信代码提交**；正式公开前需要完成隔离和安全审计。

## 8. 初始题库内容

建议 8 题（均可自动给出唯一正确输出）：

| 编号 | 题目 | 覆盖目标 |
|---|---|---|
| P1001 | A+B Problem | 基础输入输出与 AC/WA |
| P1002 | 数组求和 | 多数据输入与边界 |
| P1003 | 最大公约数 | 计算、负数/零输入边界（题面定义） |
| P1004 | 回文判断 | 字符串处理 |
| P1005 | 区间前缀和 | 多次查询 |
| P1006 | 排序去重 | 数组与排序 |
| P1007 | 最长递增子序列长度 | 复杂度、TLE 触发 |
| P1008 | 网格最短路径 | 图搜索 |

所有题必须由题面明确限制范围，至少覆盖正常、边界、反例；隐藏测试点需足以识别常见错误解法。为了稳定触发 TLE/MLE 等 verdict，应额外维护**系统诊断提交集**，而不是仅依赖这些练习题。

## 9. 项目目录建议

```text
modern-oj/
├── apps/
│   ├── web/                 # React SPA
│   │   ├── src/routes/
│   │   ├── src/components/
│   │   ├── src/features/problems/
│   │   └── src/features/submissions/
│   └── api/                 # Go HTTP API / chi
│       ├── cmd/api/
│       ├── internal/http/
│       ├── internal/problem/
│       ├── internal/submission/
│       └── internal/store/
├── services/
│   └── judge-worker/        # Go worker + go-judge client
├── db/
│   ├── migrations/
│   ├── queries/
│   └── seed/
├── infra/
│   ├── compose.yaml
│   └── judge/               # 受限环境配置（开发测试）
├── tests/
│   ├── e2e/
│   └── judge-fixtures/
├── docs/
│   └── DEMO_V0_1.md
└── README.md
```

首版保持一个 Go module 或 Go workspace 即可，不要为了模块化强行建立微服务或复杂共享包。

## 10. 分阶段执行与验收

### D0 — 工程脚手架

- 初始化 Monorepo，创建 React/Vite、Go API、Worker、Compose、基础 CI。
- 一条开发指令启动数据库与 API，Web 能获取 healthz。
- **完成条件**：新环境依照 README 可启动服务，无本机隐式依赖。

### D1 — 题库前端

- 设计 Tokens、导航、题库列表、题目详情、代码编辑器、草稿保存。
- Mock 数据驱动完整交互，移动端有可用布局。
- **完成条件**：用户可浏览题目、编辑与提交代码（提交可以暂时 Mock）。

### D2 — 真实题库 API 与数据库

- migrations/seed；列表、详情、分页/搜索；匿名 cookie；代码提交校验与持久化。
- **完成条件**：前端不再依赖 Mock 数据；提交返回数据库中的 ID。

### D3 — 真实 Judge Worker

- 集成 go-judge；C++20 编译；标准输入输出；测试点判定；任务认领与恢复。
- **完成条件**：能稳定判定 AC、WA、CE、TLE、RE，并能保留结果。

### D4 — 打通端到端与发布前验证

- 提交状态轮询；详情结果页；限流；关键测试；记录日志；Docker Compose 验证。
- **完成条件**：任意用户在受控环境完成完整闭环；重启后数据仍在；无任务永久卡死。

## 11. 必须完成的验收用例

- [ ] 题库能正确列出全部种子题，支持分页、搜索、难度过滤。
- [ ] 题目详情仅公开样例；隐藏测试点无法通过公共 API 获取。
- [ ] 代码编辑器刷新后保留本地草稿。
- [ ] 提交正确 C++20 代码得到 AC；错误代码得到 WA。
- [ ] 错误语法代码得到 CE，并展示限长日志。
- [ ] 无限循环代码得到 TLE；异常退出代码得到 RE。
- [ ] 内存和输出限制确实生效，不会拖垮宿主系统。
- [ ] 提交后显示 PENDING/JUDGING/FINISHED，不需要手动刷新。
- [ ] API 重启、Worker 重启后任务可恢复，无无限重复执行。
- [ ] 其他匿名会话不能读取本会话提交详情。
- [ ] 后端强制执行代码大小限制、请求速率限制与会话访问控制。
- [ ] 完成至少 10 个并发提交任务的集成验证，且不会丢单。
- [ ] 题库页加载不携带编辑器与特效相关的大型依赖。
- [ ] 生产模拟部署仅在内网访问 go-judge；公网入口不会直接暴露沙箱 API。

## 12. 质量与变更规则

- API 返回结构必须有明确类型；TypeScript strict，Go 对错误显式处理。
- DB schema 和 API 接口契约需版本化维护；变更应同步测试与文档。
- 编辑器、题面、提交模块独立；避免页面组件包含网络、SQL、判题逻辑。
- 严禁用硬编码假 verdict 替代真实运行结果；可以在 D1 暂用 Mock，但 D4 前必须移除。
- 除非有明确理由，**不升级到微服务、Next.js、Kubernetes**；总路线变更需单独决策。

## 13. V0.1 完成的定义

> 开发者能在原生 Ubuntu Linux 环境中通过 README 启动项目，打开浏览器选择一道题，阅读题面，编写 C++20 代码并提交；服务端使用 go-judge 实际编译和运行隐藏测试点，用户自动看到正确的 verdict、耗时和内存摘要。页面精致、响应良好、核心服务不会执行未经隔离的用户代码。此即 Demo V0.1 完成。

---

### 参考资料

- go-judge：<https://github.com/criyle/go-judge>
- go-judge API：<https://docs.goj.ac/api>
- go-judge 安装：<https://docs.goj.ac/install>
- Vite 官方指南：<https://vite.dev/guide/>
- CodeMirror 6：<https://codemirror.net/docs/guide/>
