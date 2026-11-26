# Modern OJ — V0.5 发布验收报告与运行手册

> 发布日期：2026-11-26
> 版本基线：`0.5.0`（H0–H4 交付）
> 实施规格：[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md) §3
> 架构决策：[0002-tiered-streams-and-rejudge.md](file:///home/awdec/myoj/docs/adr/0002-tiered-streams-and-rejudge.md)
> 详细记录：[v0_5_implementation_report.md](file:///home/awdec/myoj/report/2026-11-26/v0_5_implementation_report.md)

## 1. 里程碑完成总览（H0 – H4）

| 阶段 | 主题 | 状态 | 核心交付与验收结论 |
|---|---|---|---|
| **H0** | ADR-0002 与迁移落地 | **已完成** | [0002-tiered-streams-and-rejudge.md](file:///home/awdec/myoj/docs/adr/0002-tiered-streams-and-rejudge.md)、[00009_outbox_attempts_and_rejudge.sql](file:///home/awdec/myoj/db/migrations/00009_outbox_attempts_and_rejudge.sql)（`00009 -> 00008 -> 00009` 上/回滚实测通过） |
| **H1** | Outbox 发布器与分级调度器 | **已完成** | API 事务写入 `outbox_events` 并经 [outbox.go](file:///home/awdec/myoj/apps/api/internal/store/outbox.go) 异步发布至 `judge.contest` / `judge.realtime` / `judge.rejudge`；Worker [scheduler.go](file:///home/awdec/myoj/services/judge-worker/cmd/worker/scheduler.go) 分级消费与 DB 回退 |
| **H2** | 单条/整题重判与历史留痕 | **已完成** | `rejudge` / `cancel` / `attempts` / `rejudge-batches` / `queue-overview` API、`judge_attempts` 归档与原子批次进度统计 |
| **H3** | `float_eps` 误差比较器 | **已完成** | [checker.go](file:///home/awdec/myoj/services/judge-worker/internal/runner/checker.go)（`absEps` / `relEps` 默认 `1e-6`，拦截 `NaN` / `Inf`）、双语言夹具与测试 |
| **H4** | 管理端重判中心与监控面板 | **已完成** | `/admin/rejudge`、`/admin/system`、`AttemptsDrawer`、测试集 `float_eps` 配置、[h4-rejudge-and-float.spec.ts](file:///home/awdec/myoj/tests/e2e/h4-rejudge-and-float.spec.ts) |

---

## 2. 新增管理端端点与核心边界

- `POST /api/v1/admin/submissions/{id}/rejudge`、`POST /api/v1/admin/submissions/{id}/cancel`、`GET /api/v1/admin/submissions/{id}/attempts`
- `POST /api/v1/admin/problems/{id}/rejudge`、`GET /api/v1/admin/rejudge-batches`、`GET /api/v1/admin/rejudge-batches/{id}`
- `GET /api/v1/admin/system/queue-overview`
- PostgreSQL `claim_token` 与租约机制继续作为防重与幂等写回的最终权威边界；批量重判以低优通道调度，不阻塞 `realtime` 与 `contest` 提交。

---

## 3. 验证记录（2026-11-26 审查修订后复测）

- 静态与单元：`sqlc generate` 无差异；`go vet ./...`、`go build ./...`、`go test -race -count=1 ./...` 全部通过。
- 实库集成（`REQUIRE_DB_TESTS=1`，`-race`）：迁移 `00009`/`00010` 上下滚、批次进度不回退、Outbox 并发发布与清理、无 Relay 不写 Outbox、取消不记 SE、比较器快照，全部通过。
- Web：`contract:check`、`lint`、`format:check`、`typecheck`、Vitest（11 个文件 44 个用例）、`vite build` 通过。
- `make verify-judge`：21/21 真实 verdict（标准比较器 16 条 + `float_eps` 5 条，覆盖 C++20 与 Python 3 的 AC、超差 WA、`nan`）。
- `make verify-rejudge`（P1001，314 条整题重判，当时两个 Worker 同时消费）：批次 FINISHED 314/314，用时 254 s；期间 28 条实时提交全部 AC，延迟 1.63–3.66 s（中位 2.14 s，空闲基线 1.64 s）。
- 实测修订项：已完成批次在成员被单条重判后保持 FINISHED（313/313）；取消运行中的提交后，评测记录的 verdict 为空而非 `SE`。
- Playwright `h4-rejudge-and-float`：已走到最后一步（单条重判得到第 2 次结论、二次确认、整题重判批次 FINISHED），但原用例的 `getByRole("link", { name: "队列监控" })` 同时匹配页内「查看队列监控」按钮而触发严格模式错误。已改为 `exact: true`，**改后尚未重跑**，需执行 `make test-e2e` 确认。
