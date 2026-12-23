# V0.5（H0–H4）内容与完成情况审查报告

- 日期：2026-11-26
- 审查对象：工作区未提交的 V0.5 变更（最近提交 `569f9e5` 为 V0.4 G4，共 35 个修改 + 25 个新增文件）
- 依据：`archive/ToDoList/2026-11-26/v0_5_implementation_plan.md`、`docs/adr/0002-tiered-streams-and-rejudge.md`、`archive/report/2026-11-26/v0_5_implementation_report.md`、`docs/RELEASE_V0_5.md`
- 方法：逐文件阅读迁移、SQL、Go、前端与 E2E 用例；实际运行可运行的验证命令；只读查询开发库状态

## 1. 结论

V0.5 的代码与计划基本对得上，`H0–H4` 的交付物都在，静态检查与自动化测试全部通过，核心判题链路在真实环境可用。但目前**不能按"已完成验收"签字**，原因有三条：

1. **准出标志没有实测过。** 计划书为 V0.5 定的准出标志是"整题重判百条旧提交期间，前台新提交仍保持低延迟优先完成"。全仓库没有任何对应量级的测试，开发库里也从未产生过一条重判批次。
2. **实施报告中"宿主机验证已完成"与开发库状态对不上。** 迁移 `00009` 于 18:28 应用到开发库，库内最新一条提交创建于 17:57，`outbox_events`、`rejudge_batches` 在本次审查开始时均为 0 行，`judge_attempts` 全部是迁移回填的历史行。也就是说 V0.5 的重判、取消、`float_eps` 在这台机器的开发库里一次都没有跑过（详见 §4）。
3. **有 1 个已复现的逻辑缺陷和若干中低危问题**（见 §3）。

逐子任务的完成度判断：

| 子任务 | 判断 | 说明 |
|---|---|---|
| H0 ADR 与迁移 | 完成 | 迁移上下滚在实库测试中通过 |
| H1 Outbox 与分级调度 | 代码完成，有保留 | Outbox 无清理、无 Redis 时行为失真；消费者组只在启动时创建；真实 Redis 从未被测试覆盖 |
| H2 重判、取消与留痕 | 代码完成，有缺陷 | 已复现：已完成的批次在对成员单条重判后回退为 RUNNING |
| H3 `float_eps` 比较器 | 完成，测试覆盖不足 | 新增的浮点夹具没有被任何测试引用；真实沙箱只覆盖一个 C++ AC 用例 |
| H4 管理端页面 | 完成，有低危 UI 缺陷 | 取消态进度条、列表无限轮询、题目下拉只列前 50 题 |

## 2. 本次实际执行的验证

| 命令 | 结果 |
|---|---|
| `gofmt -l apps internal services db` | 无输出 |
| `sqlc generate` 后比对生成文件哈希（sqlc v1.31.1，与 CI 一致） | 无差异 |
| `go vet ./...`、`go build ./...` | 通过 |
| `go test -count=1 ./...` | 全部通过 |
| `CGO_ENABLED=1 go test -race -count=1 ./...` | 全部通过 |
| `REQUIRE_DB_TESTS=1 go test -race` 三个含实库测试的包 | 通过（隔离 schema，运行后无残留） |
| `pnpm contract:check`、`lint`、`format:check`、`typecheck` | 通过 |
| `pnpm test`（Vitest） | 11 个文件 43 个用例通过 |
| `vite build` | 通过（输出到临时目录，见下） |
| `python3 scripts/verify-judge.py` | `ALL_VERDICTS_PASS`，16/16 真实 verdict |

说明：

- `make check` 的 `check-tools` 要求 Node 24，沙箱默认 PATH 上是 Node 22，因此改用 nvm 的 v24.22.3 逐条执行等价命令。
- 沙箱的 `/tmp` 只有 10 MB，Go 链接会报 `no space left on device`，设置 `TMPDIR`/`GOTMPDIR` 后正常。这是环境问题，不是项目缺陷。
- `pnpm build` 在清空 `apps/web/dist/assets` 时被沙箱的批量删除保护拦截，改为 `vite build --outDir` 输出到 `~/.cache/v05-review-tmp/web-dist`。原 `dist/` 未被改动。
- `verify-judge` 是对运行中的开发栈执行的，副作用是开发库新增 16 条 admin 在 P1001 上的诊断提交。

`verify-judge` 运行后复查开发库：`outbox_events` 16 行且全部已发布，`judge_attempts` 新增 16 行带 `worker_id` 的记录。这说明运行中的 API 与 Worker 确实是 V0.5 代码，Outbox → Relay → 认领 → 写回 `judge_attempts` 这条主链路是通的。

未执行：

- `make test-e2e`（浏览器端）。一条列出浏览器路径的诊断命令被环境安全策略拦截，按要求没有重试，也没有尝试启动浏览器。
- `make verify-concurrency`。
- 百条量级的整题重判压测。

## 3. 缺陷与问题清单

### 3.1 高

**V05-1 准出标志未验证。** 计划书 §0 与 H1 验收都要求验证重判积压期间实时提交不被阻塞。现有测试只有：`scheduler_test.go`（3 条 + 11 条消息，用桩函数代替认领）、`store_test.go`（3 条提交验证认领顺序）、`h4-rejudge-and-float.spec.ts`（对一道只有 1 条提交的新题触发整题重判）。没有任何测试同时存在"大量重判任务"和"新实时提交"。另外 Worker 是单并发循环，一条重判任务执行期间新提交必然等待，这部分的延迟影响也没有数据。

**V05-2 已完成的批次在对成员单条重判后回退为 RUNNING（已复现）。** 位置：`db/queries/judge.sql` 的 `RefreshRejudgeBatchProgress`，调用点 `apps/api/internal/store/rejudge.go` 的 `RejudgeSubmission`。单条重判会把该提交的 `rejudge_batch_id` 置空，再按"仍挂在该批次上的提交"重算进度。实测：批次 FINISHED 2/2 → 对其中一条单条重判并判完 → 批次变为 RUNNING 1/2，`finished_at` 被清空，且不会再恢复。同理，对批次内尚未开始的提交做单条重判，批次永远到不了 `total_count`。

**V05-3 完成情况陈述缺少证据。** 见 §1 第 2 条与 §4。`v0_5_implementation_report.md` §3 与 `RELEASE_V0_5.md` §3 把 `make check`、`go test -race`、`make verify-judge`、`make test-e2e` 记为"用户确认完成"，没有附带输出。本次审查只能确认前两项成立。

### 3.2 中

**V05-4 `outbox_events` 无清理，且无 Redis 时永不发布。**
- 全仓库没有 `DELETE FROM outbox_events`，已发布事件永久保留，表只增不减。
- `apps/api/cmd/api/main.go` 只在配置了 Redis 时启动 `OutboxRelay`，但 `CreateSubmissionForUser` 无条件写 Outbox。不配 `REDIS_URL` 时"Outbox 未发布积压"恒等于历史提交总数，`/admin/system` 显示失真。
- `ClaimOutboxEvents` 在事务里 `FOR UPDATE SKIP LOCKED` 后立即提交，锁随即释放，之后才 `XADD`。多 API 实例下两个 Relay 会取到同一批事件并重复投递。重复消息最终会被 `ClaimByID` 返回空后 `XACK`，不影响正确性，但这行锁没有起到注释暗示的作用。

**V05-5 `float_eps` 的测试覆盖不足。**
- `tests/judge-fixtures/float-eps/{ac.cpp,ac.py,wa_nan.cpp}` 没有被任何脚本或测试引用，`verify-judge.py` 和夹具 README 都没有收录。
- `checker_test.go` 的"双语言"用例使用的是返回预置输出的假 go-judge 客户端，不是真实沙箱。
- 真实沙箱下的 `float_eps` 只有 h4 E2E 里一个 C++ AC 用例；超差 WA、NaN、Python 都没有在真实沙箱里验证过。
- h4 E2E 的断言偏弱：单条重判只断言抽屉里出现"管理端重判"文字（认领时就会写入，不代表判完），整题重判只断言发起成功，没有等待批次完成。

**V05-6 比较器可以原地修改已存在的测试集版本。** `SetTestSetChecker` 在激活或上传时直接更新 `test_sets.checker_type/checker_config`。V0.4 把测试集定义为不可变版本，这里改比较器却不产生新版本，`judge_attempts` 也不记录当时的比较器配置，事后无法解释"同一 `testset_id` 为什么两次结论不同"。

**V05-7 整题重判的实现与交互。**
- `RejudgeProblem` 在一个请求事务里锁住该题全部提交并逐条执行 3–4 条 SQL，没有数量上限，也没有改成后台分批。题目提交量大时会长时间持锁并阻塞请求。
- 前端"触发整题重判""取消任务""取消排队"都没有二次确认，点击即执行。

**V05-8 Redis 相关。**
- 消费者组只在 Worker 启动时创建一次（`scheduler.Init`）。Redis 重启或数据丢失后 `XREADGROUP` 持续返回 `NOGROUP`，Worker 会一直走数据库回退，新消息无人消费直到 `MAXLEN` 截断。
- 所有流相关测试都跑在内置 MiniServer 上；开发环境的 6379 端口不是 Docker 容器，无法确认是真实 Redis 还是内置实现。`XAUTOCLAIM`、`XPENDING` 等回复格式对真实 Redis 的兼容性没有验证。

### 3.3 低

**V05-9 取消态的界面与轮询。**
- `submission-result.tsx` 进度条只认 `FINISHED` 为结束，`CANCELLED` 时第 4 步"已完成"会以进行中的脉冲样式显示。
- `submissions.index.tsx:51` 按 `status !== "FINISHED"` 决定是否轮询，页面上一旦有 `CANCELLED` 条目就会每 1.2 秒无限刷新。
- `problems.$slug.tsx:167` 只在 `FINISHED` 时刷新列表，提交被取消后题库完成态不会更新。

**V05-10 `/admin/rejudge` 的题目下拉只取第 1 页 50 题**，第 51 题起无法从界面发起整题重判。

**V05-11 每条流命令新建一条 TCP 连接。** `streams.go` 里 `XReadGroup`、`XAutoClaim`、`XAck` 等都是 `dial` 后 `Close`。空闲时每轮轮询最多 6 次拨号（3 条流各一次读、一次认领）。

**V05-12 文档与实现偏差。**
- 计划写的是 `5 : 3 : 1` 加权，实现是严格优先 + 连续 8 次高优后强制检查一次重判。
- `rejudge_batches.status` 与前端样式都预留了 `CANCELLED`，但没有任何入口能把批次置为该状态。
- 管理员取消时会把未完成的 attempt 记为 `SE`，历史里看起来像系统错误。
- `checkerConfig` 传 `{}` 时 API 返回 400（两个字段都为 0），而 Worker 端同样的输入会取默认值 `1e-6`。
- `ToDoList/modern_oj_v0_3_to_v1_0_plan.md` 第 3 行状态栏仍写"G4 待签收、下一阶段 V0.5（H0）"。

## 4. 开发库状态证据

审查开始时对开发库 `modern_oj` 的只读查询（时间为 UTC，本地时间加 8 小时）：

| 项目 | 值 |
|---|---|
| 迁移 `00009` 应用时间 | 2026-11-26 10:28:00（本地 18:28） |
| 最新一条提交创建时间 | 2026-11-26 09:57:31（本地 17:57） |
| `outbox_events` 行数 | 0 |
| `rejudge_batches` 行数 | 0 |
| `judge_attempts` 中带 `worker_id` 的行 | 0（287 行全部是迁移回填） |
| `test_sets` 中 `float_eps` | 0 |
| E2E 创建的 `PF*` 题目 | 0 |

V0.5 源码的最后修改时间在 18:11–18:22 之间。`verify-judge` 会产生提交，h4 E2E 会创建 `PF*` 题目、`float_eps` 测试集、重判批次和 `ADMIN_REJUDGE` 记录，这些在库里都没有。若这些命令是在别的数据库或重置后的库上跑的，则不在此结论范围内。

## 5. 建议

1. 修 V05-2：进度重算时把"已移出批次的提交"计为已完成，或改为只增不减的计数器；补一条覆盖"批次完成后对成员单条重判"的实库测试。
2. 补 V0.5 准出标志的实测：对一道有百条以上提交的题触发整题重判，期间持续提交新代码，记录新提交的排队与完成延迟。
3. 把 `float-eps` 夹具接入 `verify-judge.py`，至少覆盖 C++/Python 的 AC、超差 WA、NaN 三种结论。
4. 给 `outbox_events` 加保留期清理；无 Redis 时不写 Outbox 或在监控面板明确标注"未启用"。
5. Worker 在 `XREADGROUP` 返回 `NOGROUP` 时重建消费者组；至少用一次真实 Redis 跑通流相关测试。
6. 修 V05-9 的三处 `CANCELLED` 处理，危险操作加二次确认。
7. 更新计划书状态栏与实施报告，把未实际执行的验证项改回"未验证"。
8. 以上处理完后把 V0.5 提交入库。当前 60 项变更全部未提交，存在丢失风险。

## 6. 处理结果（同日修订）

| 编号 | 处理 | 验证方式 |
|---|---|---|
| V05-1 准出标志未验证 | 新增 `scripts/verify-rejudge-priority.py` 与 `make verify-rejudge` | P1001 整题重判 314 条，254 s 完成；期间 28 条实时提交全部 AC，延迟 1.63–3.66 s（中位 2.14 s，基线 1.64 s） |
| V05-2 批次状态回退 | `RefreshRejudgeBatchProgress` 保留终态；单条重判时摘除成员并递减 `total_count` | 新增 2 条实库测试；实测已完成后保持 FINISHED 313/313 |
| V05-3 完成情况陈述缺证据 | 更新 `RELEASE_V0_5.md` §3、实施报告 §4、计划书状态栏 | 文档 |
| V05-4 Outbox | 认领/发布/标记同事务；已发布事件 1 小时后清理；无 Relay 不写 Outbox | 实库并发测试（两个 Relay 共发布 12 条、流长度 12、无重复）、清理测试、单元测试 |
| V05-5 `float_eps` 覆盖 | `verify-judge` 接入 `float-eps` 夹具并新增 `wa.cpp`/`wa.py`；E2E 断言加强 | `verify-judge` 21/21；E2E 走到最后一步，选择器已修但未重跑 |
| V05-6 比较器快照 | 迁移 `00010`，`judge_attempts` 记录 `checker_type`/`checker_config`，贯通 Worker、API、契约与历史抽屉 | 实库测试与实测（attempts 返回 `checkerType`） |
| V05-7 整题重判 | 三个危险操作加二次确认 | 类型检查、lint；E2E 中确认弹窗已走通。单事务逐条处理的设计未改，仍建议后续改为后台分批 |
| V05-8 Redis | `NOGROUP` 时重建消费者组并重读 | 新增单元测试。真实 Redis 仍未验证 |
| V05-9 取消态界面与轮询 | 进度条取消态、`isTerminalSubmissionStatus` 统一终态判断（列表、题目页、SSE） | Vitest 新增用例（共 44 个） |
| V05-10 题目下拉 | 分页加载全部题目 | 类型检查、lint |
| V05-11 每条命令新建连接 | 未修（`redisclient` 既有设计，影响面大于本次范围） | — |
| V05-12 文档与实现偏差 | 取消的 attempt 不再记 `SE`（实测 verdict 为空）；计划书迁移编号与状态栏已更正。`5 : 3 : 1` 表述、批次 `CANCELLED` 预留态、`checkerConfig` `{}` 语义差异保留未改 | 实库测试、实测 |

修订后的完整验证见 `docs/RELEASE_V0_5.md` §3。
