# ADR 0002：V0.5 Transactional Outbox + Redis Streams 分级队列与重判边界

- **状态**：已采纳（Accepted）
- **日期**：2026-11-26
- **关联规格**：[`ToDoList/modern_oj_v0_3_to_v1_0_plan.md`](../../ToDoList/modern_oj_v0_3_to_v1_0_plan.md) · [`ADR 0001`](./0001-queue-and-realtime-in-v0-2.md)

## 背景

在 [ADR 0001](./0001-queue-and-realtime-in-v0-2.md) 中，V0.2–V0.4 采用 PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED` 作为唯一任务认领队列，并用 Redis 承担限流与 SSE Pub/Sub 广播。

进入 V0.5 后，系统新增**整题批量重判**能力（可能瞬间入队数百至数千条 `rejudge` 任务），并在 V1.1 前需确立**赛时提交 > 实时提交 > 重判任务**的三级优先级调度边界。若继续完全依赖无分级单表轮询扫描，批量重判会直接拖慢甚至饿死正常用户的实时做题判题延迟，也不利于向公有架构中的 Redis Streams + Consumer Groups 平滑演进。

## 决策

1. **PostgreSQL Transactional Outbox + 分级 Redis Streams**：
   - 提交创建与管理端触发重判时，API 在修改 `submissions` 的同一 PostgreSQL 事务内写入 `outbox_events`（`topic` 取 `'judge.contest'`、`'judge.realtime'` 或 `'judge.rejudge'`）。
   - API 进程内运行的后台 `OutboxRelay`（通过 `FOR UPDATE SKIP LOCKED` 批量抓取 `published_at IS NULL` 记录）将事件 `XADD` 至对应 Redis Stream 并回写 `published_at`。
   - 使用 Redis Streams Consumer Group（`judge-workers`）消费三条独立分流：
     - `judge.contest`（最高优，预留给 V1.1 赛时提交）
     - `judge.realtime`（普通在线提交）
     - `judge.rejudge`（后台单条/整题重判）
2. **加权高优消费 + DB `claim_token` 双保险**：
   - Worker 每次轮询优先检查死信/超时待恢复消费者消息（`XAUTOCLAIM`），随后按 `contest > realtime > rejudge` 分级抽取待判 `submission_id`。
   - 取到 `submission_id` 后，Worker 仍必须执行 PostgreSQL `ClaimSubmissionByID` 原子获取 `claim_token` 与 `lease_until`；完成后通过 `claim_token` 条件写回 `submissions` 并推进 `judge_attempts` / `rejudge_batches`，随后向 Redis 执行 `XACK`。
   - Redis 仅作为低延迟分级调度通道，PostgreSQL 的 `claim_token` 与租约续期机制始终是防止并发重复判题、乱序写回的最后权威防线。
3. **无 Redis / 故障场景优雅降级**：
   - 当未配置 `REDIS_URL`、Redis 暂时不可用，或 Outbox 发布存在短暂滞后/租约已超时需抢救时，Worker 自动退化为 PostgreSQL 按优先级顺序的 `ClaimSubmissionWithPriority` 认领，保证“零丢单、零阻塞”。

## 影响与约束

- `submissions` 新增 `queue_priority`、`rejudge_batch_id`、`judge_attempt_seq` 与 V1.1 预留 `contest_id` 列，并允许 `CANCELLED` 终态取消滞留任务。
- 每次正式提交与重判/租约恢复结果均在 `judge_attempts` 中留痕，确保多次重判后可审计并对比历次 verdict 与性能指标。
- `/admin/system/queue-overview` 同时展示 PostgreSQL 队列水位、未发布 Outbox 积压以及三条 Redis Stream 的长度与 Consumer Group pending 数量。
