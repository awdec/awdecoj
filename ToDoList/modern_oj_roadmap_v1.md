# 现代化高颜值 OJ：总体设计与开发路线图（V1.0）

> 制定日期：2026-11-25  
> 定位：面向算法训练与编程比赛的现代化 OJ，兼顾精美视觉、快速响应、低部署成本和长期可维护性。  
> 原则：**先做出安全可靠的判题闭环，再建设比赛与社区，最后对高价值页面做高质量视觉升级。**

## 0. 项目目标与范围

### 0.1 产品定位

- 功能参照：Codeforces / 洛谷的题库、提交、比赛；LeetCode 的代码编辑体验。
- 视觉方向：现代 SaaS 风格的深色科技感，统一设计语言，精致微交互；首页具有辨识度，做题界面专注、克制。
- 初期用户：个人、小团队、社团/小型比赛；架构为后续公开运营预留扩展空间。
- 基本要求：轻量静态前端、低延迟 API、可观测的判题队列、严格隔离的不可信代码执行。

### 0.2 V1 必须完成

注册登录、题库筛选、题目详情、Markdown/LaTeX 渲染、代码编辑与草稿保存、提交判题、结果/测试点展示、提交记录、基础个人主页、后台题目和测试数据管理。

### 0.3 V1 不做

复杂微服务、Kubernetes、全站 SSR、社交网络、AI 自动解题、付费系统、多租户、分布式搜索、完整 Rating 系统、WebGL 全站特效、从零写安全沙箱。

## 1. 技术选型（定案）

| 分层 | 方案 | 决策理由 |
|---|---|---|
| Web | React 19 + TypeScript strict + Vite（当前稳定版，锁定 lockfile） | 成熟组件生态；静态部署；便于 Agent 开发 |
| 路由 | TanStack Router（基于文件的路由） | 类型安全、路由懒加载 |
| 远程数据 | TanStack Query | 缓存、失效管理、重试、状态同步 |
| UI | Tailwind CSS 4 + shadcn/ui + Lucide | 设计自由度高，组件可持有源码 |
| 动效 | Motion；按需引入 React Bits / Aceternity UI / Magic UI | 兼顾动画质量和包体积；不整库安装 |
| 编辑器 | CodeMirror 6，按需加载 | 初始负载较轻、扩展性强；Monaco 留作可替换增强方案 |
| 表单 | React Hook Form + Zod | 校验与类型管理 |
| 内容渲染 | react-markdown + remark-gfm + remark-math + rehype-katex + KaTeX | 题面和公式；严控 HTML/URL 安全 |
| API 客户端 | OpenAPI 3 + openapi-typescript + openapi-fetch | 前后端一致的类型契约 |
| 后端 | Go + chi | 模块化单体，部署与并发处理简洁 |
| 数据 | PostgreSQL + pgx + sqlc + goose | 显式 SQL、编译时类型检查、可控迁移 |
| 队列 | Redis Streams + Consumer Groups | 任务分派和故障恢复；需实现幂等与重试 |
| 推送 | SSE，轮询降级 | 判题状态主要是服务端到客户端单向通知 |
| 沙箱 | criyle/go-judge（独立隔离主机） | 复用成熟沙箱接口，不直接执行用户代码 |
| 文件存储 | S3 兼容私有对象存储；开发环境可用 MinIO | 题目测试数据不进入公开 Web 路径 |
| 部署 | Nginx + Docker Compose + Linux | 先低成本单机，后可拆分 Judge 节点 |
| 开发环境 | 原生 Ubuntu Linux + VS Code / AI Agent | 与生产一致的原生 Linux 工具链及内核 cgroup v2 / seccomp 支持 |
| 测试 | Vitest、Testing Library、Playwright、Go test、k6 | 覆盖单位、集成、端到端与压测 |
| CI/CD | GitHub Actions | 格式检查、测试、构建、部署 |

**版本纪律**：采用当前稳定版、在初始化时锁定 `pnpm-lock.yaml` 与 Go 模块版本；不依赖未验证的实验性 API。

## 2. 核心架构

```mermaid
flowchart TD
  U[浏览器] --> CDN[Nginx / CDN：静态 Web]
  U -->|HTTPS /api| API[Go API：模块化单体]
  U -->|SSE| API
  API --> PG[(PostgreSQL：权威状态)]
  API --> R[(Redis Streams / 缓存)]
  API --> OBJ[(私有对象存储)]
  API --> OUT[Transactional Outbox 发布器]
  OUT --> R
  R --> W[Judge Worker：独立服务]
  W --> OBJ
  W --> J[go-judge：Linux 隔离沙箱]
  W --> PG
  W --> R
```

### 2.1 服务边界

1. **Web**：只处理展示、交互、草稿与远程数据缓存；不可接触私有测试数据。
2. **Go API**：鉴权、题库、提交、比赛、权限、公开 API、SSE；不编译运行用户代码。
3. **Judge Worker**：获取任务、验证版本、下载测试数据、编译与逐测试点执行、汇总结果、持久化进度；由内部网络访问。
4. **go-judge**：只负责隔离执行；它的管理/API 端口不向互联网开放。
5. **PostgreSQL**：业务权威数据与最终 verdict；Redis 只负责消息与加速，不作为最终结果唯一来源。

### 2.2 业务模块（模块化单体）

`auth`、`users`、`problems`、`submissions`、`judging`、`contests`、`admin`、`notifications`、`audit`。

所有模块共享同一个 Go 应用进程和 PostgreSQL 数据库，但应通过清晰服务接口、SQL 层和内部事件边界解耦。不要一开始拆成独立微服务。

## 3. 判题与状态一致性设计

### 3.1 标准提交流程

1. 用户在题目页选择语言和输入代码，提交至 `POST /api/v1/submissions`。
2. API 校验权限、题目可见性、大小限制、语言、频率；数据库事务中写入 `submissions` 与 `outbox_events`。
3. Outbox 发布器将对应 `submission_id` 发布到 Redis Streams；失败可重试。
4. Judge Worker 消费任务，使用数据库原子状态变更取得执行权，避免重复提交导致重复写入。
5. Worker 从私有对象存储获取测试数据，在受限沙箱内编译/运行；记录各测试点资源占用和状态。
6. Worker 以事务持久化测试点结果与最终 verdict，随后确认消息；API 通过 SSE 通知页面更新。
7. 若 SSE 中断，前端用 `GET /api/v1/submissions/{id}` 轮询补偿；最终结果仍以数据库为准。

### 3.2 提交状态

`QUEUED → COMPILING → RUNNING → {AC, WA, TLE, MLE, RE, CE, OLE, SE}`；必要时支持 `CANCELLED`。每次判题有 `attempt` 与 `worker_id`。重复任务必须幂等；worker 崩溃需认领超时任务并重试；超过阈值进入错误队列并告警。

### 3.3 判题规则初版

- 语言：**C++20、Python 3**；Java/Rust 后续扩展。
- 题目：标准输入输出、单文件、常规逐测试点比对。
- Checker：初版标准比较（定义清晰的行尾/空白规则），自定义 SPJ 留给第二阶段。
- 资源：编译和运行分别设置 CPU、墙钟、内存、进程数、输出大小、磁盘与文件数量限制；语言采用独立配置。
- 编译器、运行时、判题语言配置需固定版本；判题记录保存题目版本、测试数据版本及执行环境版本，便于复现与重判。
- 评测结果不能只凭进程退出码判定；须区分 CE/TLE/MLE/RE/OLE/SE 等。

### 3.4 沙箱安全底线

**用户代码永不在 API 容器、数据库主机或开发者日常工作主机直接执行。**

独立 Judge 主机/隔离 VM，控制内核权限、cgroups、seccomp/namespace、文件系统、进程与网络；禁用默认出站网络访问；禁止访问 Docker Socket、云元数据地址、敏感挂载与宿主密钥；执行临时目录用后销毁。

注意：某些 go-judge 示例使用 `--privileged` 启动容器，这不是公开生产环境可以直接照搬的安全配置。必须经过最小权限加固、威胁测试和隔离评审后才允许接收互联网用户代码。容器隔离本身不等于绝对安全。

## 4. 数据模型（初版）

- `users`、`sessions`、`roles`、`user_roles`
- `problems`、`problem_versions`、`problem_tags`、`problem_tag_links`
- `test_sets`、`test_case_metadata`（仅存私有对象键和校验信息）
- `submissions`、`submission_test_results`、`judge_attempts`
- `outbox_events`、`audit_logs`
- `contests`、`contest_problems`、`contest_participants`、`contest_submissions`（第二阶段）

设计约束：提交代码和判题结果应能按用户、题目、时间高效分页；单独维护必要索引；比赛题目的计分规则必须版本化。对于高频统计，先 SQL 聚合 + 合理索引，确有性能瓶颈再缓存或预聚合。

## 5. 前端信息架构和视觉设计

### 5.1 页面结构

| 页面 | 主要内容 | 动效强度 |
|---|---|---|
| `/` 首页 | Hero、动态数字、题库入口、排行榜预览、产品介绍 | 高（按需加载） |
| `/problems` 题库 | 搜索、标签、难度筛选、分页、完成状态 | 低至中 |
| `/problems/$slug` 题目详情 | Markdown + KaTeX、代码编辑器、运行/提交、结果面板 | 低，功能优先 |
| `/submissions` 提交列表 | 状态筛选、分页、状态变化 | 中 |
| `/submissions/$id` 提交详情 | 编译信息、测试点、资源使用 | 低至中 |
| `/contests` 比赛列表 | 报名、倒计时、赛况 | 中 |
| `/contests/$id` 比赛详情 | 题目、榜单、公告、参赛状态 | 低至中 |
| `/users/$name` 个人主页 | 资料、统计、提交热力图、成就 | 中至高 |
| `/admin/*` 后台 | 题目管理、上传测试数据、重判、审计 | 低 |

### 5.2 设计系统

- **风格**：深色优先的现代科技感；可切换亮色主题。
- **主色**：深石墨背景 + 克制的蓝青/紫色强调；功能状态（AC/WA/TLE 等）使用统一语义颜色；避免全页面滥用荧光。
- **版式**：12 栏栅格、统一间距与圆角变量；最大内容宽度分层控制，编辑区支持宽屏和拖拽分栏。
- **基础组件**：Button、Input、Select、Dialog、Drawer、Tabs、Table、Toast、Tooltip、Skeleton、Badge、Pagination。
- **业务组件**：ProblemCard、DifficultyBadge、TagFilter、CodeEditor、SubmissionStatus、TestCasePanel、Scoreboard、ContestTimer、ProfileHeatmap。
- **无障碍**：键盘可用、对比度、焦点可见、ARIA、尊重 `prefers-reduced-motion`。
- **动画规范**：导航、Hover、弹出层、提交成功反馈；首页允许更炫，题面阅读与编辑页面使用克制动画；避免动画阻断操作。

### 5.3 组件依赖纪律

- `shadcn/ui` 是核心基础组件体系，统一 token 与样式。
- `Motion` 是唯一默认 JavaScript 动画系统。
- `React Bits`、`Aceternity UI`、`Magic UI` 作为按需复制/封装的**素材来源**，不是三套并行的设计系统。
- GSAP 只在经评估的特殊复杂时间轴场景下引入；3D/WebGL 不是初版依赖。
- 第三方组件进入项目必须检查许可、无障碍、维护状态、包体积和性能。

### 5.4 做题页关键交互

- 桌面端双栏：左题面、右编辑器；可拖动宽度，窄屏切换标签页。
- 浏览器 `localStorage/IndexedDB` 保存草稿，按 `(user, problem, language)` 区分；敏感终端或公用机器可关闭持久化。
- CodeMirror 6 懒加载；语法包按语言加载。
- 运行测试（仅可信/限额测试与样例运行）、提交判题、结果展开、快捷键、字体大小、暗亮主题。
- 提交成功后即时出现 QUEUED，不用等待同步判题返回。

## 6. API 与基础安全

### 6.1 API 设计

HTTP REST `/api/v1`，统一分页结构、错误码、请求 ID 与时区处理；OpenAPI 3 文件作为前后端协作契约，TypeScript 客户端由 `openapi-typescript` 生成。示例端点：

```text
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/me
GET    /api/v1/problems
GET    /api/v1/problems/{slug}
POST   /api/v1/submissions
GET    /api/v1/submissions
GET    /api/v1/submissions/{id}
GET    /api/v1/submissions/{id}/events    # SSE
POST   /api/v1/admin/problems
POST   /api/v1/admin/problems/{id}/testsets
POST   /api/v1/admin/submissions/{id}/rejudge
```

### 6.2 Web 安全要求

- 密码采用 Argon2id 等合适口令哈希；会话用 `HttpOnly + Secure + SameSite` Cookie，必要时配合 CSRF 防护。
- 注册、登录和提交接口做限速与额度控制；后台实施 RBAC + 操作审计。
- 上传文件限制大小、内容类型、解压比例与文件路径；防 ZIP Slip/压缩炸弹；测试数据不允许匿名读。
- Markdown/题解默认不信任 HTML，严格过滤外部 URL 与可执行内容，防 XSS。
- HTTPS、依赖扫描、密钥管理、CORS 最小化，日志脱敏。

## 7. 仓库结构

```text
modern-oj/
├── apps/
│   └── web/                   # React + Vite Web
├── services/
│   ├── api/                   # Go 单体 API
│   └── judge-worker/          # Go 判题 Worker
├── contracts/
│   └── openapi.yaml           # API 契约
├── packages/
│   └── api-client/            # 自动生成的 TS 类型/客户端
├── deploy/
│   ├── compose/               # local / production Compose
│   ├── nginx/
│   └── judge/                 # 安全策略、节点配置
├── docs/
│   ├── architecture/
│   ├── adr/                   # 架构决策记录
│   ├── product/
│   ├── runbooks/              # 部署/故障处理
│   └── designs/               # Token、UI 规范
├── scripts/
├── .github/workflows/
├── AGENTS.md                   # AI Agent 项目约定
├── Makefile
└── README.md
```

**原则**：单仓库，Web 使用 pnpm；Go 模块按服务独立管理；不在 MVP 引入 Nx/Turborepo、Kubernetes、分布式配置中心。

## 8. 实施路线图（按验收门槛推进）

### M0：项目契约与技术骨架

- 固定范围与 V1 验收标准；制作信息架构、关键用户流程、设计 token。
- 初始化 Monorepo、Git、格式校验、CI、原生 Ubuntu、Compose、PostgreSQL、Redis、MinIO 开发环境。
- 建立 Go API、OpenAPI 契约、前端路由、错误处理、日志、Health Check。
- **验收**：一条命令启动本地依赖；Web 能获取 API 健康检查；CI 全绿。

### M1：高质量 UI 基础与题库（先用 Mock API）

- 构建顶部导航、侧栏、深浅主题、基础组件、Skeleton、空态和异常态。
- 完成首页、题库、题目详情的高保真界面。
- 接入 Markdown、KaTeX、CodeMirror、路由分包与草稿存储。
- **验收**：题库可搜索分页，做题页可编辑与恢复草稿；移动端与键盘交互可用。

### M2：业务后端与内容管理

- 完成账号/会话、权限、题目模型、题目版本、测试数据上传、管理后台。
- 建立数据库迁移、种子数据、统一 API 合约、基础安全防护。
- **验收**：管理员可创建一道含私有测试数据的题目；普通用户只能读取公开题面。

### M3：完整判题闭环——V1 核心里程碑

- `Submission` + outbox + Redis Streams + Worker + go-judge 沙箱适配层。
- 实现 C++20/Python 3 编译执行、逐测试点比较、资源限制、状态存储、SSE 与轮询降级。
- 构造 AC/WA/TLE/MLE/RE/CE/OLE/SE 的自动测试样例，执行故障注入。
- **验收**：用户提交到 verdict 页面显示全链路稳定；Worker 崩溃后任务可恢复且不重复计分；隐私测试点不泄露。

### M4：可公开测试的 MVP

- 个人主页、历史提交、筛选和分页、后台重判、部署脚本、备份、监控。
- 进行性能压测、安全审查、用户体验走查和跨浏览器测试。
- 先进行受控测试，再逐步开放更多真实用户提交。
- **验收**：端到端功能通过；回滚/备份恢复演练通过；沙箱经过独立环境安全评审。

### M5：比赛系统（已于 2026-11-26 决策移至 V1.1）

> **范围更新说明**：经确认，比赛系统移至 **V1.1** 实施；V0.3–V1.0 的具体小版本拆解（V0.3 账号与个人主页 → V0.4 对象存储与出题后台 → V0.5 分级队列与重判 → V1.0 品牌首页与公网准入）见 [`modern_oj_v0_3_to_v1_0_plan.md`](./modern_oj_v0_3_to_v1_0_plan.md)。

- 比赛创建、报名、比赛题目版本快照、限时提交、赛时可见性规则。
- ICPC 风格罚时排名、封榜、解封、管理端公告、赛后重判。
- **验收**：能够组织一次真实小规模 ICPC 风格模拟赛，排名与罚时计算经自动测试验证。

### M6：品牌视觉升级与扩展

- 首页 Hero、动态数字、精细的页面转场、成就与统计图。
- 按需接入精选 React Bits / Aceternity UI / Magic UI；验收性能预算。
- 后续考虑 SPJ、OI 计分、更多语言、题解社区、Rating、智能题目推荐。
- **验收**：动效无明显卡顿，核心做题路径性能未倒退；新增功能不破坏判题安全边界。

## 9. 性能与质量门槛

| 指标 | 设计目标（需要实测，不代表目前已经达到） |
|---|---|
| 常规页面首屏 JS | gzip 压缩后尽量 ≤ 250 KiB，不计按需加载的编辑器/可视化 chunk |
| LCP | 真实用户 p75 ≤ 2.5s |
| INP | 真实用户 p75 ≤ 200ms |
| CLS | 真实用户 p75 ≤ 0.1 |
| 题库 API | 约定测试负载下 p95 ≤ 300ms（排除网络 RTT，单独测试） |
| 判题状态 | Worker 状态变更后尽量 1s 内推送或轮询可见，观测 p95 |
| 操作可用性 | 登录、题目、提交、判题、后台全链路 Playwright 测试 |
| 可恢复性 | Redis 消息重复/Worker 崩溃不引起最终结果重复提交或丢失 |
| 安全 | 所有公开提交代码必须在隔离节点受控执行；生产上线前必须审查 |

性能预算是项目目标，而非技术栈自动保证的指标；采用 Web Vitals、Lighthouse、真实用户监控和压测综合验收。针对 CodeMirror、图表、3D 效果、特效组件实现路由分包和延迟加载。

## 10. 开发与部署路线

### 本地环境

原生 Ubuntu Linux + pnpm + Go + Docker Compose（无需考虑 WSL2 兼容）。

本地开发即可使用原生 Linux 内核验证 cgroup v2、seccomp 等沙箱资源限制；面向公网开放前仍需在独立隔离的 Judge 主机/VM 完成最终安全边界审计。

### 初始生产部署

- Web：Vite 静态产物交给 Nginx（或 CDN 静态托管）。
- API：Go 应用容器；PostgreSQL、Redis、对象存储私有访问。
- Judge：独立 VM/主机，最小权限网络与文件系统，禁止公开管理端口。
- 运维：HTTPS、结构化日志、Prometheus/Grafana 或简化指标平台、数据库与测试数据备份、异常告警。
- 小规模验证阶段可用适中配置运行 Web/API/DB，Judge 根据隔离要求分离。**不要以同机部署方便为理由牺牲不可信代码隔离。**

## 11. AI Coding Agent 协作规范

1. `AGENTS.md` 明确项目架构、代码规范、技术栈、禁止项、目录所有权和最小完成定义。
2. 每项功能先写 **验收标准 → OpenAPI/数据模型 → 测试 → 实现 → 文档**；禁止 Agent 先写完整页面再补接口猜测。
3. UI 先使用可运行的 Mock API，所有真实 API 必须通过契约/类型生成接入。
4. Judge 相关代码严格禁止绕开沙箱、禁用验证、暴露测试数据或使用开发机直接执行用户提交。
5. 每轮小范围修改，执行 `lint/typecheck/test/build`，涉及用户流程增加 Playwright 测试。
6. 外部 UI 组件必须进行许可证、依赖、无障碍与包体积审查；不得为了动效无条件引入重量级库。
7. 架构变动写 ADR；不允许 Agent 自行把 Go 换 Node、Vite 换 Next.js、Redis Streams 换其他队列，除非形成明确的新决策。

## 12. 项目启动的第一张任务清单

- [ ] 创建仓库 `modern-oj`、根目录 README、AGENTS.md、`.editorconfig`
- [ ] 初始化 `apps/web`：React + Vite + TS strict + pnpm
- [ ] 接入 Tailwind v4、shadcn/ui、统一设计 Token、暗亮主题
- [ ] 接入 TanStack Router/Query、API Client 契约生成
- [ ] 开始 `/`、`/problems`、`/problems/$slug` 三个前端页面的 Mock 版
- [ ] 初始化 `services/api`：chi、健康检查、OpenAPI、结构化日志
- [ ] Compose 启动 PostgreSQL、Redis、MinIO；数据库迁移
- [ ] 选定 go-judge 集成方案并单独记录安全威胁模型
- [ ] 打通最小闭环：创建题目 → 用户提交 → 队列 → Worker → verdict
- [ ] 配置 CI：前端 lint/typecheck/test/build、Go test、接口契约检查

## 13. 决策冻结与演进边界

**冻结**：React + Vite、Go 模块化单体、PostgreSQL、Redis Streams、独立 Judge Worker、CodeMirror 6、Tailwind + shadcn/ui、原生 Ubuntu 开发与 Linux 生产。

**可替换**：CodeMirror → Monaco；MinIO → 托管 S3；Nginx → CDN；缓存策略；动画素材库；Judge Worker 的底层沙箱适配器（保持接口稳定）。

**规模增长后再讨论**：多 Judge 节点、独立比赛排行聚合服务、全文搜索、持久化事件系统、Kubernetes、复杂 SSR/SEO 架构。扩展以实际指标和瓶颈为前提，不提前进行微服务拆分。

---

## 参考文档

- Vite: https://vite.dev/guide/
- shadcn/ui for Vite: https://ui.shadcn.com/docs/installation/vite
- TanStack Router: https://tanstack.com/router/latest/docs/installation/with-vite
- TanStack Query: https://tanstack.com/query/latest
- Motion: https://motion.dev/docs/react
- CodeMirror 6: https://codemirror.net/docs/guide/
- go-judge: https://github.com/criyle/go-judge
- Isolate（替代研究对象）: https://github.com/ioi/isolate
- Redis Streams: https://redis.io/docs/latest/develop/use-cases/streaming/
- Core Web Vitals: https://web.dev/articles/vitals
- OWASP Container Hardening: https://owasp.github.io/DevSecOpsGuideline/2-Process/2-3-Build/2-3-3-Container-Security/2-3-3-2-Container-Hardening/
