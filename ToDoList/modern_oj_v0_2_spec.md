# Modern OJ — V0.2 实施规格（Hardened Core & Controlled Beta）

> **原位归档** · 以下为历史规格，版本与勾选状态仅代表当时记录。参见[当前任务](README.md)。

> 状态：已完成（E0–E4 全部验收通过，见 [`../docs/RELEASE_V0_2.md`](../docs/RELEASE_V0_2.md)）
> 制定日期：2026-11-26
> 基线文档：[`modern_oj_demo_v0_1_spec.md`](./modern_oj_demo_v0_1_spec.md) · [`../docs/DEMO_V0_1.md`](../docs/DEMO_V0_1.md)
> 上位路线：[`modern_oj_roadmap_v1.md`](./modern_oj_roadmap_v1.md)
> 架构决策：[`../docs/adr/0001-queue-and-realtime-in-v0-2.md`](../docs/adr/0001-queue-and-realtime-in-v0-2.md)

## 1. 产品目标与范围边界

**版本定位**：在 Demo V0.1（本地 C++20 最小真实判题闭环）已全部验收通过的基础上，补齐**多语言判题（C++20 + Python 3）、单测试点结果摘要、提交历史与工作台体验（含公开样例在线自测）、SSE 实时状态推送与多实例共享限流、生产级沙箱隔离与可观测性**，使 Modern OJ 达到**可在独立 Linux 环境开放给小团队/社团内测的受控测试版（Controlled Beta）**标准。

### 1.1 V0.2 必做（P0）

1. **契约与并发可靠性门禁（E0）**
   - 建立 `contracts/openapi.yaml` 单一 API 契约源，前端通过契约生成 TypeScript 类型并纳入校验门禁。
   - 补齐真实 PostgreSQL 下的多 Worker 并发认领、租约过期接管、旧 `claim_token` 拒写、重试耗尽转 `SE` 集成测试。
   - CI 增加 PostgreSQL 迁移校验、`sqlc` 生成一致性检查、`go test -race` 数据库集成测试与 Playwright 核心 E2E。
2. **判题引擎增强（E1）**
   - 新增 **Python 3**（`python3`）沙箱判题：先执行字节码语法预检区分 `CE` 与运行期异常，再逐测试点隔离运行；全部 8 道种子题通过 C++20 与 Python 3 双参考解复核。
   - 状态机细化为 `PENDING → COMPILING → RUNNING → FINISHED`。
   - 将输出超限从 `WA` 独立拆分为 **`OLE`（Output Limit Exceeded）**。
   - 新增 `submission_test_results` 持久化单测试点脱敏摘要（`ordinal`、`is_sample`、`verdict`、`time_ms`、`memory_kb`），明确采用**首错短路或全点执行**的单一一致口径并在文档与前端显著说明（默认：运行全部测试点以统计准确 `passed_count` 与资源峰值，编译失败或系统错误除外）。
   - CodeMirror 6 按语言动态懒加载 `@codemirror/lang-cpp` / `@codemirror/lang-python`；本地草稿按 `(problemId, language)` 隔离保存并兼容迁移 V0.1 草稿。
3. **刷题工作台与提交历史闭环（E2）**
   - 新增当前匿名会话的历史提交列表 API 与 `/submissions` 页面（支持按题目、verdict、语言筛选与分页）。
   - 题库列表返回当前匿名会话对每道题的完成状态（`SOLVED` / `ATTEMPTED` / `UNTRIED`）。
   - 题目工作台支持桌面端**可拖拽双栏宽度**（记忆比例、双击复位）、快捷键提交（`Ctrl/Cmd + Enter`）、题目内“我的提交”标签页（支持查看历史代码并一键回填）、单测试点结果网格 `TestCasePanel`、公用设备关闭本地草稿持久化开关。
   - 新增**公开样例在线自测（Run Samples）**：支持针对题目公开样例或用户自定义短输入（≤4 KiB）在 `go-judge` 沙箱中运行并返回输出比对结果，采用独立严格限流，不写入正式 `submissions` 记录。
4. **SSE 实时推送与共享基础设施（E3）**
   - 本地与生产环境引入内网 **Redis**。
   - 实现 `GET /api/v1/submissions/{id}/events`（SSE 单向推送 + 会话归属校验），判题阶段与进度变更 1s 内送达浏览器；SSE 断线或超时自动回退至短轮询。
   - API 提交与自测限流支持基于 Redis 的多实例共享计数（保留单机内存实现作为本地无 Redis 降级或测试实现），暴露 `429` 限流计数。
   - 任务认领继续沿用经验证的 PostgreSQL `FOR UPDATE SKIP LOCKED` + 租约 + `claim_token`（见 ADR-0001）。
5. **生产级隔离拓扑、可观测性与发布验收（E4）**
   - 提供生产部署拓扑（Nginx HTTPS + 静态前端 + Go API + PostgreSQL + Redis 与**独立 Judge 主机/VM** 分离），固化沙箱编译器/运行时根文件系统（消除宿主机 `/usr` 直挂耦合），配置 `JUDGE_TOKEN` 内网鉴权与禁公网出站。
   - 全链路 `X-Request-ID` 透传；API 与 Worker 暴露内网 Prometheus `/metrics`。
   - 完成 k6 性能压测、PostgreSQL 备份恢复与回滚演练、依赖许可证/安全复核，形成 `docs/RELEASE_V0_2.md` 验收报告。

### 1.2 V0.2 明确不做（留至 V0.3 / V1.0）

- **账号注册/登录、密码找回、匿名历史绑定、RBAC 权限与个人主页**（经确认推迟至 V0.3）
- **管理后台、可视化出题、ZIP 测试数据包上传与 S3/MinIO 对象存储迁移**（推迟至 V0.3）
- **Transactional Outbox + Redis Streams 任务队列切换**（推迟至多 Judge 节点扩容或 V0.3，见 ADR-0001）
- **比赛系统、排行榜、封榜、自定义 SPJ、交互题、Hack、社区讨论、Rating、Kubernetes**

---

## 2. 系统架构与环境基线（V0.2）

- **环境约定**：开发与生产环境统一采用**原生 Ubuntu / Linux**（无需考虑 Windows / WSL2 兼容），本地开发与 CI 均可直接依托原生 Linux 内核验证 `go-judge` 的 cgroup v2（`memory`、`pids`、swap 限制）与 `seccomp` 沙箱边界。

```mermaid
flowchart TD
  U["浏览器 React 19 + Vite"] -->|"HTTPS REST /api/v1"| N["Nginx 反向代理 / 静态托管"]
  U -->|"SSE /submissions/:id/events + 轮询降级"| N
  N --> API["Go API · chi"]
  API --> PG[("PostgreSQL 18: 权威业务与任务认领")]
  API --> R[("Redis: 共享限流 + SSE 事件广播")]
  W["独立 Judge Worker"] -->|"FOR UPDATE SKIP LOCKED + 租约"| PG
  W -->|"发布状态变更事件"| R
  W -->|"内网 HTTP + JUDGE_TOKEN"| J["独立节点 go-judge 沙箱 (C++20 / Python 3)"]
```

---

## 3. 数据模型演进

所有变更通过新增 `db/migrations/00004_*.sql` 完成，严禁修改已应用的 `00001`–`00003` 迁移。

### 3.1 `submissions` 扩展

- `language`：允许 `'cpp20' | 'python3'`。
- `status`：允许 `'PENDING' | 'COMPILING' | 'RUNNING' | 'FINISHED'`（兼容旧客户端对非 `FINISHED` 态的处理）。
- `verdict`：允许 `'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'OLE' | 'CE' | 'SE'`。
- `judge_env_version TEXT`：记录判题执行环境/编译器标识（如 `go-judge-1.14.1/g++-11.4`、`python-3.12`），支持结果可追溯。
- 新增索引：`idx_submissions_session_problem_created ON submissions(session_token_hash, problem_id, created_at DESC)`，加速题目内提交历史与题库完成态查询。

### 3.2 新增 `submission_test_results`

- `submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE`
- `ordinal INT NOT NULL`
- `is_sample BOOLEAN NOT NULL DEFAULT FALSE`
- `verdict TEXT NOT NULL`（`AC|WA|TLE|MLE|RE|OLE|SE`）
- `time_ms INT NOT NULL`
- `memory_kb INT NOT NULL`
- `PRIMARY KEY (submission_id, ordinal)`

**安全铁律**：该表物理上不包含 `input_text`、`expected_output_text`、`actual_output` 等任何文本列，从数据库结构层杜绝隐藏测试数据经提交查询接口泄露的可能。重试判题写回时在单事务内先清理旧尝试残留明细再写入最终有效明细（校验 `claim_token`）。

---

## 4. API 契约（OpenAPI 3.1 单一事实源）

契约文件位于 `contracts/openapi.yaml`，涵盖以下端点：

| 方法 | 路由 | 状态 | 说明 |
|---|---|---|---|
| `GET` | `/api/v1/healthz` | V0.1 已有 | 存活检查 |
| `GET` | `/api/v1/readyz` | V0.1 已有 | 数据库（及启用 Redis 时的依赖）就绪检查 |
| `GET` | `/api/v1/problems` | V0.2 扩展 | 分页筛选；若有匿名会话 Cookie 则附带每题 `userStatus`（`SOLVED\|ATTEMPTED\|UNTRIED`） |
| `GET` | `/api/v1/problems/{slug}` | V0.2 扩展 | 题面、公开样例、限制与支持语言配置 `supportedLanguages` |
| `POST` | `/api/v1/problems/{slug}/run-samples` | V0.2 新增 | 公开样例或自定义短输入（≤4 KiB）沙箱自测，独立限流（默认会话 5 次/分钟、IP 15 次/分钟） |
| `POST` | `/api/v1/submissions` | V0.2 扩展 | 支持 `cpp20` / `python3`，返回 `202 + submissionId` |
| `GET` | `/api/v1/submissions` | V0.2 新增 | 当前匿名会话提交列表（分页，支持 `problemSlug`、`verdict`、`language` 筛选，不含大段 `sourceCode`） |
| `GET` | `/api/v1/submissions/{id}` | V0.2 扩展 | 当前匿名会话提交详情（含 `sourceCode`、`compileLog` 与 `testResults[]`） |
| `GET` | `/api/v1/submissions/{id}/events` | V0.2 新增 | 当前匿名会话提交状态 SSE 实时事件流 |
| `GET` | `/metrics` | V0.2 新增 | 仅监听内网管理地址的 Prometheus 指标端点 |

---

## 5. 分阶段执行与验收标准

### E0 — 契约收敛与并发可靠性护栏（已完成）
- [x] `contracts/openapi.yaml` 完整定义现有公开 API，前端通过契约生成类型（`apps/web/src/lib/api-contract.gen.ts`）并消除手写重复响应结构。
- [x] Go 路由测试（`apps/api/internal/httpserver/contract_test.go`）校验真实 HTTP 响应结构、路由表与契约一致。
- [x] 新增 PostgreSQL 独立 Schema 集成测试（`services/judge-worker/internal/store/store_test.go`）与 Worker 协程故障注入测试（`services/judge-worker/cmd/worker/main_test.go`），覆盖：10 并发 Worker 认领零重领、过期 `JUDGING` 任务重领、旧 `claim_token` 续租与写回均被拒绝、租约丢失立即取消沙箱执行、超过 `max_attempts` 自动标记 `SE`。
- [x] `.github/workflows/ci.yml` 增加 PostgreSQL 18 服务容器，执行 `make migrate`、`sqlc` 无差异检查、`pnpm contract:check` 与 `CGO_ENABLED=1 go test -race ./...`。

### E1 — 判题引擎增强（Python 3 + OLE + 测试点明细）（已完成）
- [x] `go-judge` 支持 `python3` 语法预检（语法错误判 `CE` 并返回脱敏截断日志）与测试点运行。
- [x] 全部 8 道种子题均通过 C++20 与 Python 3 标准解复核。
- [x] 超大输出触发真实 `OLE` 而非 `WA`；`make verify-judge` 覆盖双语言全量 verdict。
- [x] `GET /api/v1/submissions/{id}` 返回 `testResults[]`，且单测/E2E 断言绝不含隐藏输入输出。
- [x] 编辑器支持切换 C++20 / Python 3，语言高亮包按需懒加载，草稿按 `(problemId, language)` 独立持久化。

### E2 — 做题工作台与提交历史闭环（已完成）
- [x] `/submissions` 页面与题目内“我的提交”Tab 支持筛选、分页、查看代码与一键回填编辑器。
- [x] `/problems` 题库正确展示当前匿名会话的 `已通过 / 尝试中` 标记；清除或更换会话后隔离生效。
- [x] 桌面端做题页支持拖拽调整左右分栏宽度并持久化比例；支持 `Ctrl/Cmd + Enter` 提交与关闭本地草稿开关。
- [x] 公开样例自测接口与面板可用，支持运行默认公开样例与 ≤4 KiB 自定义输入，超限返回 `429`。

### E3 — SSE 实时推送与共享基础设施（已完成）
- [x] `infra/compose.yaml` 集成内网 Redis；API 限流在多实例共享 Redis 下准确返回 `429 + Retry-After`。
- [x] 提交后前端通过 SSE 在 1s 内依次接收 `COMPILING`、`RUNNING`、`FINISHED` 事件；阻断 SSE 时自动降级短轮询拿到最终结果。
- [x] 其他匿名会话请求 `/api/v1/submissions/{id}/events` 返回 `404`。

### E4 — 生产隔离拓扑、可观测性与发布验收（已完成）
- [x] 提供生产级双层部署配置（应用节点 + 独立 Judge 节点）、Nginx HTTPS 配置与容器化编译运行根文件系统。
- [x] 输出《go-judge 生产威胁模型与加固清单》及《数据库备份恢复与回滚手册》。
- [x] API 与 Worker 暴露 `/metrics` 与全链路 `X-Request-ID`。
- [x] 完成 k6 压测脚本与实测（题库 API p95 = 0.83ms ≤ 300ms，首屏共享 JS gzip ≤ 250 KiB），输出 `docs/RELEASE_V0_2.md`。

---

## 6. V0.2 完成定义（Definition of Done）

1. E0–E4 全部验收清单可复现通过，无任何 Mock verdict 或跳过沙箱捷径。
2. `make check`、`make verify-judge`、`make test-e2e`、`make verify-concurrency` 与 k6 压测全部通过。
3. 隐藏测试点在数据库、API、SSE、日志与前端产物中零泄露。
4. 生产隔离拓扑在原生 Linux 环境完成验证，文档、OpenAPI 契约、数据库迁移与 ADR 全部同步。
