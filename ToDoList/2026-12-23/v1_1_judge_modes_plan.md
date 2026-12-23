# V1.1 ICPC / IOI 赛制实施计划

2026-12-23 · 状态：已完成实现与验收（负责人已给出明确赛制规则，覆盖此前草案中的 OI 延迟揭晓与子任务方案）

验收报告：`../../report/2026-12-23/v1_1_judge_modes_report.md`。Dev 数据库 `oj_dev` 已应用 00015；常驻 Dev API/Worker（8080 等）需用户在宿主侧执行 `make dev`（或 `make dev-restart`）重启后运行新二进制。Stable 未改动。

## 规则口径（按负责人 22:35 指令）

- 仅实现两种赛制：**ICPC（`icpc`）** 与 **IOI（`ioi`）**。
- **IOI**：评测全部测试点，测试点分数均分（单点满分 `100 / N`，本次总分 `round(100 * 通过数 / 总点数, 2)`，满分 100）。记录本次得分 `score` 与逐测试点结果（不含隐藏输入/输出）。
- **ICPC**：按顺序评测，遇到**第一个非 AC 测试点即停止**，后续测试点不运行。只显示答题状态（verdict），**不记录通过测试点数与分数**（`passed_count = NULL`、`score = NULL`，不写 `submission_test_results` 行）。
- **模式绑定**：`submissions.judge_mode` 在提交创建时写入（默认 `icpc`），重判不改变该绑定。列表、详情、做题页提交面板与个人主页提交记录均按该条提交绑定的 `judge_mode` 渲染。
- **做题页提交**：提交栏提供 ICPC / IOI 切换（`localStorage` 记忆上次选择），随 `POST /api/v1/submissions` 的 `judgeMode` 发送。
- **个人主页**：在头部「编辑资料」左侧放操场形（两端半圆胶囊）切换开关（仅本人主页显示；左侧 IOI 蓝色、右侧 ICPC 黄色，点击左右切换），与做题页提交栏共享 `localStorage` 默认提交赛制偏好（`modern-oj:editor-judge-mode`）；主页指标（已解题、尝试过、总提交、通过提交）、各难度通过、热力图与语言分布固定为全部赛制累计，不受开关影响；主页不放「提交记录」卡片。
- **历史兼容**：旧提交迁移后 `judge_mode = 'icpc'`，历史 `passed_count` 保留在库中但 ICPC 视图一律不展示通过点数；题库「已解题」仍按单次 `verdict = 'AC'` 去重。
- **标程验证**：出题后台 `solution_verifications` 保持全量评测逻辑（runner `JudgeMode` 为空时走原有全量行为），不受 ICPC 短路影响。

## 数据模型与迁移（00015，无改写已应用迁移）

- `submissions.judge_mode TEXT NOT NULL DEFAULT 'icpc' CHECK (judge_mode IN ('icpc','ioi'))`
- `submissions.score DOUBLE PRECISION NULL CHECK (score IS NULL OR (score BETWEEN 0 AND 100))`
- `submissions.passed_count` 去掉 `NOT NULL` 与默认值，重判重置 `passed_count = NULL, score = NULL`。
- `judge_attempts` 保持原有 NOT NULL `passed_count`（内部审计汇总，SQL 层 `COALESCE(...,0)` 兼容 ICPC 空值），不扩大权限面（表级授权自动覆盖新列）。

## 验收要点

1. Runner 单测（已过）：ICPC 第 2 点 WA 时总调用次数为 1 次编译 + 2 次运行，`Score=nil`、`TestResults` 为空、落库 `passed_count` 为 NULL；IOI 部分通过返回正确均分分数与全量结果。
2. Go store / httpserver / 隔离库集成测试通过（含 least privilege）：非法 `judgeMode` 返回 400，ICPC 详情不泄露逐点明细/通过数，主页 `judgeMode` 过滤生效。
3. Dev 数据库 `oj_dev` 已应用 00015；隔离一次性 Postgres 库 + 新 API（18080）+ 新 Worker + 真实 go-judge 沙箱已跑通 ICPC 第 2 点短路、IOI 4/6 得 66.67 分等 4 组真实判题与主页过滤。
4. 前端 Vitest 164/164、lint（0 warning）、typecheck、contract:check、包体积预算通过；桌面 1440px 与移动端 390px 截图检查切换与对齐均无横向溢出。
