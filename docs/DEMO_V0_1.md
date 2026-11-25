# Modern OJ — Demo V0.1 实施状态与运行手册

> 更新日期：2026-11-25  
> 上位规格：[`../modern_oj_demo_v0_1_spec.md`](../modern_oj_demo_v0_1_spec.md)  
> 总体路线：[`../modern_oj_roadmap_v1.md`](../modern_oj_roadmap_v1.md)

## 1. 阶段状态

| 阶段 | 内容 | 状态 | 完成条件 |
|---|---|---|---|
| D0 | 工程脚手架、Web/API/Worker 骨架、Compose、CI | **已完成** | 新环境按 README 可启动，Web 能获取 healthz |
| D1 | 设计系统、题库、题目详情、CodeMirror、草稿 | **已完成** | 可浏览题目、编辑与提交（当时为 Mock） |
| D2 | 迁移、种子数据、真实 API、匿名会话、前端接入 | **已完成（2026-11-25）** | 前端不再依赖 Mock；提交返回数据库 ID |
| D3 | go-judge、C++20 编译、测试点判定、任务恢复 | 下一步 | 稳定判定 AC/WA/CE/TLE/RE 并保留结果 |
| D4 | 轮询、结果页、限流、E2E、Compose 验证 | 未开始 | 受控环境完整闭环；重启不丢数据、不永久卡死 |

## 2. D2 完成内容

### 2.1 数据库与迁移

- goose 迁移由 `db/migrations` 内嵌执行，`make migrate` / `make dev` 自动应用。
- `problems`、`test_cases`、`submissions` 三张业务表与规格 §5 对齐；`problems` 额外增加稳定题号 `code`（P1001…），用于产品展示与搜索。
- 索引：`submissions(status, lease_until, created_at)`、`submissions(session_token_hash, created_at DESC)`、`test_cases(problem_id, ordinal)`。
- 种子迁移写入 **8 道题 / 56 个测试点**（12 个公开样例、44 个隐藏测试点），包含：
  - P1002、P1004、P1005、P1006、P1007、P1008 的性能/大数据用例；
  - 64 位溢出、负数、零、单元素、全重复、无解等边界。
- 全部 56 个测试点已用独立参考解复核；`00003_fix_grid_case.sql` 修正了一处网格样例的期望步数。
- 隐藏测试点的 input/output 只存在于 PostgreSQL；公开详情 API 只返回 `is_sample = TRUE`。

### 2.2 Go API

| 方法 | 路由 | 行为 |
|---|---|---|
| `GET` | `/api/v1/problems` | 分页；`q`、`difficulty`、`tag` 筛选；返回标签和难度统计 |
| `GET` | `/api/v1/problems/:slug` | 题面、标签、限制、公开样例；不返回隐藏测试点 |
| `POST` | `/api/v1/submissions` | 校验并写库；返回 `202`、`submissionId`、`PENDING` 与 `Location` |
| `GET` | `/api/v1/submissions/:id` | 仅当前匿名会话可读；返回状态、源码、测试点计数与资源字段 |
| `GET` | `/api/v1/readyz` | 数据库连通性检查 |

- 数据层：pgx v5 连接池 + sqlc 生成查询；`sqlc.yaml` 与 `db/queries` 已入库。
- 匿名会话：32 字节随机 token 的 `HttpOnly`、`SameSite=Lax` Cookie；数据库只存 SHA-256 摘要，不存原始 token。
- 提交校验：`application/json`、请求体 ≤128 KiB、源码 ≤64 KiB、仅 `cpp20`、题目必须已发布。
- 归属校验：无 Cookie 或使用其他会话查询同一 submission 均返回 `404`，不泄露存在性。
- 错误统一为 `{"error":{"code":"...","message":"..."}}`；提交响应 `Cache-Control: no-store`。
- `APP_ENV=production` 时必须显式设置 `DATABASE_URL`，并默认启用 Secure Cookie；可用 `COOKIE_SECURE` 覆盖。

### 2.3 前端接入

- 题库列表改为 TanStack Query 调用真实 API：服务端搜索、难度/标签筛选、分页与统计；加载态、错误态、空态齐全。
- 题目详情按 slug 请求 API；题面、样例、限制来自数据库；CodeMirror 仍按路由懒加载。
- 提交调用真实 `POST /api/v1/submissions`，成功后显示数据库 UUID；结果卡按 1.2s 短轮询读取。
- **D2 没有 Judge Worker**，因此提交会保持 `PENDING`，界面明确说明「判题 Worker 尚未接入」，不显示假 verdict。
- `/submissions/:id` 读取真实提交、源码与状态；无 Cookie 或其他会话显示「找不到这条提交」。
- D1 的本地 Mock 题库、Mock 判题与本地 submission 存储已全部移除。

### 2.4 保留的 D1 能力

- Markdown + KaTeX 题面，公开样例复制。
- CodeMirror 6 C++20 高亮、12–20px 字号、明暗主题、按路由懒加载。
- 草稿按 `problemId + cpp20` 保存到 `localStorage`，350ms 防抖、卸载补写、重置确认。
- 桌面双栏；移动端「题面与样例 / 代码与提交」Tab；编辑器不在题库页加载。
- Motion、`prefers-reduced-motion`、Tooltip/Dialog/Skeleton/Pagination。

## 3. 本地启动

```bash
make setup
make dev
```

`make dev` 会启动 PostgreSQL、执行 goose 迁移、再启动 API 与 Web。

| 页面/服务 | 地址 |
|---|---|
| 题库 | <http://127.0.0.1:5173/problems> |
| 题目示例 | <http://127.0.0.1:5173/problems/a-plus-b> |
| 提交详情 | 提交后点击结果卡「查看提交详情」 |
| API | <http://127.0.0.1:8080> |
| PostgreSQL | `127.0.0.1:5432` |

单独操作数据库：

```bash
make migrate
make migrate-status
make db-logs
```

停止：`Ctrl-C` 结束 API/Web；`make dev-down` 停止数据库容器。

## 4. D2 验收记录

| 检查项 | 结果 |
|---|---|
| `make migrate` 首次执行 | PASS：00001_schema、00002_seed |
| 8 道题 / 56 个测试点入库 | PASS：12 公开样例 + 44 隐藏 |
| 种子数据正确性 | PASS：独立参考解复跑 **56/56**（含 6 个大数据用例） |
| 公开详情只返回样例 | PASS：P1001 仅 1 个 sample；无隐藏字段 |
| 列表分页与筛选 | PASS：8 题、pageSize=6、难度/标签/关键词组合 |
| 提交成功 | PASS：HTTP 202、UUID、Location、PENDING |
| 源码与 total_count 落库 | PASS：P1001 total_count=6 |
| 会话 Cookie 属性 | PASS：HttpOnly、SameSite=Lax、Path=/、Max-Age |
| 数据库只存摘要 | PASS：session_token_hash 长度 64，不等于原始 token |
| 本会话读取提交 | PASS：200，含状态、源码、计数 |
| 无 Cookie / 其他会话读取 | PASS：均为 404 |
| 提交响应缓存 | PASS：`Cache-Control: no-store` |
| 超过 64 KiB 源码 | PASS：400 `source_too_large` |
| 未发布/不存在题目 | PASS：404 |
| 非 JSON / 超大请求体 | PASS：415 / 413（handler 单测） |
| `readyz` | PASS：数据库 up |
| 前端真实题库 | PASS：8 题、搜索「前缀和」→ P1005、困难 2 题、BFS 1 题、第二页 2 题 |
| 前端真实提交 | PASS：排队中 / PENDING，无假 AC；源码写入数据库 |
| 提交详情与会话隔离 | PASS：本会话可读；新浏览器上下文 404 |
| 草稿/字号/主题/移动端 | PASS：刷新保留、明暗切换、移动端 Tab 正常 |
| 题库页不加载编辑器/KaTeX | PASS：资源列表无 CodeMirror / KaTeX |
| 浏览器 console error / pageerror | 0 |
| `make check` | PASS（Web 27 个单测 + Go handler/session 测试 + 构建） |

D2 浏览器验收同样使用本机 `playwright-core` + 系统 Chromium 的临时脚本；正式 Playwright 套件在 D4 入库。

### 包体积

| 产物 | 大小（gzip） | 加载时机 |
|---|---|---|
| 首屏共享 JS | 约 **198 KiB** | 题库页 |
| 首屏 CSS | 约 **8 KiB** | 题库页 |
| 题目页路由 chunk | 约 **150 KiB** | 进入题目页 |
| CodeMirror chunk | 约 **169 KiB** | 编辑器挂载时 |
| KaTeX 字体 | 按公式实际使用 | 题面出现公式时 |

题库页不请求编辑器与 KaTeX；首屏低于 250 KiB 预算。

## 5. 依赖

- Go：chi、pgx v5、sqlc 生成查询、goose、google/uuid。
- Web：React 19、TanStack Router/Query、Tailwind 4、Radix 原语、CodeMirror 6、react-markdown/remark/rehype、KaTeX、Motion。
- 许可证均为 MIT / Apache-2.0 / ISC；版本由 `pnpm-lock.yaml` 与 `go.sum` 锁定。完整传递依赖审查在 D4 发布前复核。

## 6. 当前明确缺口

- Judge Worker 尚未消费 PENDING 任务，go-judge 未启用（D3）。
- verdict、测试点结果、时间/内存统计、租约续期与重试尚未实现（D3）。
- 限流与配额尚未实现（D4）。
- 正式 Playwright 测试套件与 CI E2E 未入库（D4）。
- 生产部署、Nginx、备份与监控不在 V0.1 范围。
- 匿名会话没有账户恢复机制；清除 Cookie 后无法再读取旧提交。

## 7. 关键决策与安全边界

- **队列**：V0.1 使用 PostgreSQL `FOR UPDATE SKIP LOCKED` + 租约，D3 由 Worker 认领。
- **推送**：V0.1 使用短轮询，不引入 SSE。
- **会话**：匿名 opaque Cookie；DB 仅存哈希；提交查询按 `(id, session_token_hash)` 过滤。
- **隔离**：API 永不执行用户代码；隐藏测试点绝不经公开 API 下发。
- **真实性**：D2 不生成 verdict；没有 Worker 时任务保持 PENDING，不伪造 AC/WA。
- **范围**：Demo 默认仅限本地/受控环境，正式公开前必须完成独立隔离与安全评审。

## 8. 下一步（D3）

1. Worker 连接 PostgreSQL，原子认领 PENDING 任务并维护租约。
2. 启动 go-judge 受限实例，编译 C++20，执行全部测试点。
3. 按空白分词比较 output，聚合 AC/WA/TLE/MLE/RE/CE/SE，写回结果。
4. 实现重试上限、过期租约恢复、claim_token 防覆盖与结构化日志。
5. 前端结果页不再只显示 PENDING；轮询获取真实 verdict 和资源摘要。
6. 构造 AC/WA/TLE/MLE/RE/CE 的系统诊断提交集并记录验收证据。
