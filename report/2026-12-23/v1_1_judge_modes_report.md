# V1.1 ICPC / IOI 判题模式实施与验收报告

日期：2026-12-23  
范围：仅 Dev 环境与本地隔离测试资源；**Stable 环境（3000 / 8081 / 5433 / 6380）全程未触碰**；未执行 Git 提交，未回滚或覆盖工作区并行的头像与文档归档改动。  
对应计划：`../../ToDoList/2026-12-23/v1_1_judge_modes_plan.md`

## 1. 交付结论

负责人要求的 ICPC / IOI 两种赛制、模式绑定与主页切换已实现，并已完成真实 go-judge 沙箱端到端验证：

1. **ICPC 赛制（`icpc`）**：按顺序评测测试点，遇到首个非 AC 测试点立即停止，后续测试点不执行。`submissions.passed_count` 与 `submissions.score` 写入 `NULL`，不写 `submission_test_results`；提交详情接口即使读到历史遗留数值也会强制屏蔽（`passedCount: null`、`score: null`、`testResults: []`）。前端详情、列表与个人主页均只显示答题状态/判定结果，不显示通过测试点数与分数。
2. **IOI 赛制（`ioi`）**：评测全部测试点，测试点分数均分满分 100，本次得分 `round(100 * 通过数 / 总点数, 2)`（全 AC 为 `100`）。记录 `score`、`passed_count` 与逐测试点结果；前端展示「本次得分」、通过测试点数、单点分值以及每个测试点的得分（未通过点显示 `0 分`）。不泄露隐藏测试点输入/输出。
3. **模式绑定**：`submissions.judge_mode` 在创建提交时写入（未显式指定时默认 `icpc`），随提交持久保存；重判重置 `passed_count`/`score` 和逐点结果但**保留 `judge_mode` 不变**。做题页历史面板、全局提交记录、提交详情、个人主页提交记录均读取并展示该条提交自身的 `judgeMode`（`JudgeModeBadge`）并按其渲染数值。
4. **提交入口**：做题页底部提交栏新增 `ICPC` / `IOI` 切换按钮（带规则提示与 `aria-pressed`），选择通过 `localStorage`（`modern-oj:editor-judge-mode`）记忆，随 `POST /api/v1/submissions` 的 `judgeMode` 发送。后端对非法 `judgeMode` 返回 HTTP 400 `invalid_judge_mode`。
5. **个人主页切换**：个人主页新增 `ICPC 赛制 / IOI 赛制` 分段切换（默认 ICPC），请求 `GET /api/v1/users/{username}/profile?judgeMode=icpc|ioi`，联动顶部 4 项指标、「各难度通过」和下方「提交记录」（最近 10 条）。使用 `keepPreviousData` 避免切换闪烁；非终态状态显示中文状态标签（如「排队中」），详情链接仅对本人或管理员显示。热力图与语言分布仍为全赛制累计，已在切换控件旁文案明确说明。原有「热力图与右栏卡片顶底像素对齐」布局保持不变。

## 2. 数据库与迁移说明（00015）

- 新增 `db/migrations/00015_judge_modes.sql`（未修改已应用迁移）：
  - `submissions.judge_mode TEXT NOT NULL DEFAULT 'icpc'` + `CHECK (judge_mode IN ('icpc','ioi'))`
  - `submissions.score DOUBLE PRECISION NULL` + `CHECK (score IS NULL OR (score BETWEEN 0 AND 100))`
  - `submissions.passed_count` 执行 `DROP NOT NULL` 与 `DROP DEFAULT`
  - Down 先将 `NULL` 刷为 `0` 再恢复非空约束，最后删除新列。
- **发现并修复表所有权阻塞（关键）**：Dev 库中 `submissions` 属主是初始化超级用户 `oj_dev`，而 `local_env.py` 的 `prepare_database` 以 `oj_migrator` 执行 `migrate`。`GRANT ALL PRIVILEGES` 不含 `ALTER TABLE` 所需的所有权，若不改属主，`make dev` 会在 00015 报 `must be owner of table submissions`（`00014` 只改 `users` 所以未暴露此问题）。
  - 在 `db/migrations/roles.go` 的 `ProvisionRoles` 中，沿用 `users` 的接管先例，把 `users` 与 `submissions` 中属于 `current_user` 的表转交 `oj_migrator`（同时避免影响同 schema 其他对象），并补充了 `ALTER TABLE submissions` 的迁移角色探针到 `postgres_least_privilege_test.go`。
- `judge_attempts.passed_count` 维持 `NOT NULL`，SQL 写库处用 `COALESCE(sqlc.narg(passed_count)::int, 0)` 兼容 ICPC 的空值参数，不扩大表结构与权限面。
- 新列自动被既有表级 `GRANT` 覆盖：`oj_app`（API）具备读写权限，`oj_worker` 具备 `SELECT/UPDATE`；已用 Dev 真实角色连接实测验证（事务内更新后 `ROLLBACK`）。

## 3. 主要代码改动

- **Runner / Worker**（`services/judge-worker/`）：
  - `RunParams` 增加 `JudgeMode`。`""`（默认、标程验证）保留全量评测行为；`icpc` 遇到非 AC 即 `break` 且不收集逐点结果，`PassedCount` 为 `0`、`Score` 为 `nil`，`ExecutedCount` 记录实际执行点数；`ioi` 全量执行并计算均分 `Score`（CE 记 `0` 分）。
  - Worker 正式判题传入 `claimed.JudgeMode`，`FinishParams.PassedCount` 改为 `*int32` 并新增 `Score *float64`、`CurrentCase int32`：ICPC 传 `nil` 的 `passed_count` 与 `score`，`current_case` 写入实际执行点数（如首错在 #2 则记 2）；IOI 写入真实分数。`judge_attempts` 快照保持数值兼容。
  - 出题后台标程验证（`solution_verifications`）不传 `JudgeMode`，保持全量评测，不受 ICPC 短路影响。
- **API 与契约**（`apps/api/`、`db/queries/`、`contracts/openapi.yaml`）：
  - 列表/详情 SQL 与 Go 模型补充 `judge_mode` 与 `score`，`passed_count` 改为可空；`GetUserProfileStats` 与 `ListRecentSubmissionsForUser` 支持 `judgeMode` 参数过滤。
  - 提交详情与 SSE 事件映射适配可空 `passedCount`；详情接口对 ICPC 强制清空逐点明细与数值。
  - OpenAPI 新增 `JudgeMode` 枚举，更新 `CreateSubmissionRequest`、`Submission`、`SubmissionListItem` 与 profile 查询参数，已同步生成 `api-contract.gen.ts`（`contract:check` 通过）。

## 4. 前端展示

- 共享组件/工具：`features/submissions/judge-mode-badge.tsx`（`ICPC` / `IOI` 徽标）、`format-score.ts`（整数不带小数、非整数保留 2 位、空值显示 `—`）、`types.ts`（赛制说明与中文状态标签）。
- 提交详情 `SubmissionResult`：
  - ICPC：3 列指标（评测结果 / 耗时峰值 / 内存峰值），规则说明条，无「通过测试点」「本次得分」与测试点明细。
  - IOI：4 列指标含「本次得分」，上方显示通过测试点数与单点分值，逐点卡片显示「测试点得分」。
- 全局提交记录表：保持原有 9 个表头不变（不破坏既有表头断言），语言列并排显示语言徽标与赛制徽标，结果列下方对 IOI 显示得分，「通过」列仅 IOI 显示 `passed/total`，ICPC 显示 `—`。
- 题目内「我的提交」面板与主页 `ProfileSubmissionList` 同步按绑定赛制展示。

### 实拍截图（隔离真实判题环境）

- ICPC 个人主页：`assets/judge_modes/profile_icpc.png`
- IOI 个人主页（切换后指标与提交记录联动）：`assets/judge_modes/profile_ioi.png`
- ICPC 部分通过提交详情（只显示状态，无通过数/明细）：`assets/judge_modes/icpc_partial_detail.png`
- IOI 部分通过提交详情（4/6，66.67 分，逐点分值）：`assets/judge_modes/ioi_partial_detail.png`
- 全局提交记录表（混合 ICPC / IOI 徽标与得分）：`assets/judge_modes/submissions_table.png`

## 5. Dev 数据库迁移实况

- 目标库：Dev `127.0.0.1:15432/oj_dev`（容器 `myoj-dev-postgres-1`）。
- 迁移前 `submissions` 共 **144** 行，goose 版本 14；使用新编译的 `migrate` 二进制按 `local_env.py` 的标准两步执行（`-init-roles` 后 `oj_migrator` 跑 `migrate`），全部沿用 Dev 既有 `.key` 密码，未改变角色口令。
- 迁移后核验：
  - goose 版本 = **15**；`submissions` 属主变为 `oj_migrator`；行数仍为 **144**，144 条历史提交全部 `judge_mode = 'icpc'`。
  - `passed_count` 可空且无默认值；`score` 为 `double precision` 可空；`judge_mode` 非空默认 `'icpc'`。
  - 以 `oj_app` / `oj_worker` 身份连接更新新列成功（回滚未落盘）；Dev 常驻 8080 API 正常响应（未登录 401 为预期行为）。
  - 旧常驻 Dev API / Worker 对新列完全向后兼容，可继续运行到重启。

## 6. 自动化与真实沙箱验收

为避免旧常驻 Worker 抢占新赛制任务，真实判题验收在**独立一次性 Postgres 18 容器**（端口 15499，`--tmpfs` + `--rm`）中新建独立库 `oj_e2e` 进行，使用新编译的 API（18080）、Worker（`REDIS_URL=""` 走数据库轮询，不碰 Dev Redis）与真实 go-judge（`127.0.0.1:5050`）：

1. **单元与数据库集成测试**：
   - 一次性 Postgres 容器上设置 `REQUIRE_DB_TESTS=1` 运行 `apps/api/internal/store`、`services/judge-worker/internal/store`、`runner`、`apps/api/internal/httpserver`，全部通过（含 `TestPostgresAppRoleLeastPrivilege`、worker `TestWorkerRoleLeastPrivilege` 和 00015 隔离 schema 迁移）。
   - Runner 模式单测覆盖：ICPC 第 2 点 WA 仅调用 1 次编译 + 2 次运行、ICPC 全 AC、IOI 2/3 得 66.67 与 3/3 得 100、IOI CE 得 0 分。
2. **真实沙箱判题结果**（`a-plus-b` 共 6 个测试点；特制代码在第 2 点 `0 0` 与第 5 点 `-1000000000 -1000000000` 故意输出错误，其余 4 点正确）：

   | 提交 | API 结果 | 数据库落库 | 明细行数 |
   | --- | --- | --- | --- |
   | ICPC 部分正确 | `WA`，`passedCount=null`，`score=null`，`currentCase=2`，`testResults=[]` | `judge_mode=icpc`，`passed_count=NULL`，`score=NULL`，`current_case=2` | 0 |
   | IOI 部分正确 | `WA`，`passedCount=4`，`score=66.67`，`currentCase=6`，未通过序号为 `[2, 5]` | `judge_mode=ioi`，`passed_count=4`，`score=66.67`，`current_case=6` | 6 |
   | ICPC 全 AC | `AC`，`passedCount=null`，`score=null`，`currentCase=6` | `icpc` / `NULL` / `NULL` | 0 |
   | IOI 全 AC | `AC`，`passedCount=6`，`score=100` | `ioi` / `6` / `100` | 6 |

   - 默认不传 `judgeMode` 创建提交 → 落库与详情均为 `icpc`；传非法 `judgeMode="oi"` → HTTP 400。
   - `GET /api/v1/users/admin/profile?judgeMode=icpc` 与 `?judgeMode=ioi` 分别返回 2 次对应赛制提交，统计与 `recentSubmissions` 模式完全一致。
3. **前端静态检查与测试**（Node 24）：
   - `prettier --check`、`eslint .`（0 error / 0 warning）、`tsc --noEmit`、`contract:check` 全部通过。
   - Vitest：**34 个测试文件、164 个用例全部通过**（新增 `formatScore`、ICPC 详情屏蔽历史数值与明细、IOI 逐点得分、主页列表按绑定模式渲染及访客隐藏详情链接等测试）。
   - 生产构建：`vite build --outDir <全新临时目录>` 成功，`check-bundle-budget.mjs` 输出 `BUNDLE_BUDGET_OK`（最大常规页约 159.9 KiB gzip，预算 250 KiB）。
4. **Chromium E2E（针对隔离栈 `E2E_BASE_URL=http://127.0.0.1:15173`）**：
   - `d4-journey.spec.ts`（首段 ICPC 默认提交断言无 `6/6`、无「通过测试点」与测试点明细；第二段切换 IOI 断言 `100 分`、`6/6` 和 `#6` 逐点结果；以及编译日志测试）、`f0-auth.spec.ts` 个人主页用例、`submissions-layout.spec.ts` 表格对齐用例：**共 6 项执行全部通过**（末次 `min-w` 微调前跑通 5 项 + 微调后复跑 `submissions-layout` 通过）。
   - 桌面 1440px 与移动端 390px 实测 `document.documentElement.scrollWidth` 无页面横向溢出，截图已人工复查。

## 7. 资源清理与后续操作（需用户在宿主侧执行）

- 隔离验证用的 API（18080）、Worker、Vite（15173）进程均已停止，一次性 Postgres 容器（15499）已停止并自动删除，不留临时数据库。
- 由于沙箱内无法访问用户级 `systemd` 总线，**Dev 常驻 API（8080）与 Worker 仍在运行旧二进制**。数据库迁移 00015 已经就绪，用户只需在宿主终端执行：
  ```bash
  make dev   # 或 make dev-restart
  ```
  即可重建并重启 Dev 的 API、Worker 与 Web，在 `http://127.0.0.1:5173` 正式体验 ICPC / IOI 提交与个人主页切换。
- 构建与截图缓存副本位于仓库外 `/home/awdec/.cache/myoj-gotmp/`（因沙箱批量删除保护未强行删除，不影响仓库与运行服务）。
- 后续若要发布 Stable（含 `00015` 迁移与 `roles.go` 表所有权接管），须在用户明确授权后走正式发布流程；本次未做任何 Stable 变更。
