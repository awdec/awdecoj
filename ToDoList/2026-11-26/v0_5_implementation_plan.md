# V0.5（H0–H4）分级队列、重判系统与 `float_eps` 比较器实施计划

- 关联蓝图：[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md) §3
- 架构决策：[0002-tiered-streams-and-rejudge.md](file:///home/awdec/myoj/docs/adr/0002-tiered-streams-and-rejudge.md)

## 1. 阶段拆分与验收标准

1. **H0：ADR-0002 与数据库迁移 `00009`**
   - 新增 [00009_outbox_attempts_and_rejudge.sql](file:///home/awdec/myoj/db/migrations/00009_outbox_attempts_and_rejudge.sql)（含 `-- +goose Down`）：
     - `outbox_events`（`judge.contest` / `judge.realtime` / `judge.rejudge`）与未发布部分索引；
     - `rejudge_batches` 与 `judge_attempts`（记录 `INITIAL` / `LEASE_RECOVERY` / `ADMIN_REJUDGE` 历次评测结论、`time_ms`、`memory_kb`、`judge_env_version`、`results_json`）；
     - `submissions` 支持 `CANCELLED` 状态、新增 `queue_priority`、`rejudge_batch_id`、`judge_attempt_seq` 与 V1.1 预留列 `contest_id UUID NULL`。
   - **验收**：PostgreSQL 实库验证 `00009 -> 00008 -> 00009` 迁移与回滚零报错。

2. **H1：Outbox 发布器与 Redis Streams 分级调度**
   - 扩展 `internal/redisclient`（原生 RESP2 支持 `XAdd` / `XGroupCreateMkStream` / `XReadGroup` / `XAutoClaim` / `XAck` / `XLen` / `XPendingSummary`）。
   - API 提交/重判事务内同库写入 `submissions` 与 `outbox_events`；API 后台启动 `OutboxRelay` 将未发布事件投递至对应 Redis Stream。
   - Worker 支持按 `contest > realtime > rejudge` 加权消费（`5 : 3 : 1` 严格高优优先 + 饥饿防线），经 Redis Stream 取到 `submission_id` 后回查 DB `ClaimSubmissionByID` 并持 `claim_token` 互斥写回；Redis 不可用或 Stream 无任务时无缝回退至 PostgreSQL 按优先级扫描认领。
   - **验收**：多条 `rejudge` 积压期间新提交 `realtime` / `contest` 任务优先被调度，不阻塞实时判题；断 Redis 时 DB 回退照常判题。

3. **H2：单条/整题重判、取消与历史评测留痕**
   - 新增管理端契约与接口（需 `problem_setter` 或 `admin`，写 `audit_logs`）：
     - `POST /api/v1/admin/submissions/{id}/rejudge`
     - `POST /api/v1/admin/submissions/{id}/cancel`
     - `GET /api/v1/admin/submissions/{id}/attempts`
     - `POST /api/v1/admin/problems/{id}/rejudge`
     - `GET /api/v1/admin/rejudge-batches`、`GET /api/v1/admin/rejudge-batches/{id}`
     - `GET /api/v1/admin/system/queue-overview`
   - 重判前先将旧终态结果归档至 `judge_attempts`，再按目标题目当前激活 `active_testset_id` 与 `active_version_id` 重置提交并写入 `outbox_events`；重判完成写回新 verdict 并原子推进 `rejudge_batches.completed_count`。用户题库完成态与个人主页直接基于 `submissions` 计算，保证零统计漂移。

4. **H3：`float_eps` 误差比较器与配置入口**
   - 在 `services/judge-worker/internal/runner` 实现 `CheckerSpec` 与 `CompareFloatEps`（逐 token 解析有限浮点，`abs_eps` / `rel_eps` 默认 `1e-6`，拒绝 `NaN` / `Inf` 与多余/缺失 token）。
   - API 测试集上传与激活支持配置并持久化 `test_sets.checker_type`（`standard` | `float_eps`）与 `checker_config`（`{"absEps":..., "relEps":...}`），Worker 判题、标程验题与样例自测统一读取执行。
   - 新增 `tests/judge-fixtures/` 浮点误差夹具并在 Worker 单测中校验 C++20 与 Python 3 双语言精确边界。

5. **H4：管理端重判中心 `/admin/rejudge` 与队列健康面板 `/admin/system`**
   - 前端新增 [admin.rejudge.tsx](file:///home/awdec/myoj/apps/web/src/routes/admin.rejudge.tsx)（整题重判、单条提交查询/重判/取消、批量进度轮询、`judge_attempts` 历史对比抽屉）、[admin.system.tsx](file:///home/awdec/myoj/apps/web/src/routes/admin.system.tsx)（Redis Streams 积压深度/pending 与 PostgreSQL 队列/Outbox/租约水位监控）、提交详情页管理快捷按钮与历次评测对比。
   - 补齐 OpenAPI 契约测试、Go 单测与 PostgreSQL 集成测试、Vitest 及 Playwright E2E，全量通过 `make check`、`go test -race ./...`、`make verify-judge` 与 `make test-e2e`。
