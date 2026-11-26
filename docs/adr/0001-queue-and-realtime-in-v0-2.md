# ADR 0001：V0.2 任务队列保持 PostgreSQL SKIP LOCKED，引入 Redis 承担共享限流与 SSE 广播

- **状态**：已采纳（Accepted）
- **日期**：2026-11-26
- **关联规格**：[`ToDoList/modern_oj_v0_2_spec.md`](../../ToDoList/modern_oj_v0_2_spec.md) · [`ToDoList/modern_oj_roadmap_v1.md`](../../ToDoList/modern_oj_roadmap_v1.md)

## 背景

在总体路线图 V1.0 中，长期目标架构采用 **PostgreSQL Transactional Outbox + Redis Streams + Consumer Groups** 分发判题任务，并使用 **SSE（轮询降级）** 推送判题状态。

在 Demo V0.1（D0–D4）中，我们采用了阶段性简化方案：
1. Judge Worker 直接通过 PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED` + `lease_until` 租约续期 + `claim_token` 条件写回认领任务；
2. API 使用进程内存固定窗口限流；
3. 前端使用短轮询查询状态。

进入 V0.2（受控内测版）时，我们需要支持多 API 实例水平扩展下的**共享限流**与 **SSE 实时判题进度推送**，同时需要决定是否在 V0.2 同步将任务认领机制从 PostgreSQL 迁移至 `Transactional Outbox + Redis Streams`。

## 决策

在 V0.2 阶段采取**职责正交演进**方案：

1. **判题任务队列**：继续沿用 PostgreSQL `FOR UPDATE SKIP LOCKED` + 租约续期 + `claim_token` 乐观条件写回作为权威任务队列，并在 V0.2 E0 补齐多 Worker 并发认领与故障注入集成测试。
2. **实时事件与共享限流**：在 V0.2 E3 引入内网 **Redis**，专门承担两项无持久权威状态负担的职责：
   - API 多实例共享速率限制（提交接口与公开样例自测接口的 IP/会话限流计数）；
   - Worker 状态推进（`COMPILING` / `RUNNING` / `FINISHED`）到 API SSE 连接的轻量级 Pub/Sub 事件广播（Redis 抖动或断连时，前端自动回退到基于 PostgreSQL 的 `GET /api/v1/submissions/{id}` 短轮询，业务正确性零受损）。
3. **长期演进保留**：不引入任何非 Redis Streams 的第三方消息队列；当单库认领轮询成为多 Judge 节点扩展瓶颈或进入 V0.3+ 时，再按路线图切换至 `Transactional Outbox + Redis Streams`。

## 理由

- **故障面更小**：PostgreSQL `SKIP LOCKED` + `claim_token` 已在 V0.1 经过真实恢复验证，单次提交只需写一张表，无需在 V0.2 同时维护 Outbox 后台扫描发布器、Stream ACK 与死信重投两套状态恢复机制。
- **契合受控内测规模**：小团队/社团内测（1–4 个 Judge Worker 进程、峰值数十并发提交）下，PostgreSQL 行锁认领开销极低（亚毫秒级）。
- **优雅降级**：将 Redis 限定在“限流计数 + SSE 瞬态广播”后，PostgreSQL 仍是唯一权威状态源，即使 Redis 短暂重启也不会导致丢单或重复判题。

## 影响与约束

- Worker 状态更新接口需封装事件通知抽象（`StatusNotifier`），以便 V0.2 E3 注入 Redis Pub/Sub 实现，且本地单测可无 Redis 运行。
- 限流器需抽象 `Limiter` 接口（内存实现用于单元/轻量开发测试，Redis 实现用于多实例与生产拓扑）。
- 后续若切换至 `Outbox + Redis Streams`，数据库层现有的 `claim_token` 条件写回仍将保留作为幂等防重最后防线。
