# Modern OJ — V1.1.0 发布验收记录

> 版本基线：`1.1.0`（Git Tag：`v1.1.0`）
>
> 上一基线：`v1.0.7`（发布提交 `fa7670813905e273df71326a415de5c40bb57232`）
>
> 发布范围：本机 Stable（`http://127.0.0.1:3000`）。腾讯云轻量生产环境仍按独立手册另行发布，本次不改动云端。

## 1. 本版交付

- **ICPC / IOI 双判题模式**（迁移 `00015_judge_modes.sql`）：
  - **ICPC（`icpc`）**：按测试点顺序评测，遇到首个非 AC 测试点立即短路停止，后续测试点不运行；只反馈答题状态，`passed_count` 与 `score` 写 `NULL`，不写 `submission_test_results`，API 详情即使遇到历史数据也不返回通过点数、分数与逐点明细。
  - **IOI（`ioi`）**：评测全部测试点，按测试点均分计分（`round(通过数 / 总点数 * 100, 2)`，满分 100），返回 `score` 与逐测试点结果（不含隐藏输入/输出）；编译错误返回 `score = 0`。
  - `submissions.judge_mode` 在创建提交时绑定（省略时默认 `icpc`），重判保持原绑定不变；出题后台标程验题（`solution_verifications`）保持全量评测，不受 ICPC 短路影响。
  - 前端做题页提交栏提供 ICPC / IOI 切换并记忆本机偏好；提交详情、做题页提交面板、提交记录列表均按提交绑定的 `judgeMode` 渲染；提交记录「语言」列附赛制徽标，IOI 在「通过」列展示 `通过点数/总点数`、ICPC 显示 `—`。
- **个人主页第一期与赛制偏好联动**（迁移 `00014_user_avatar.sql`）：
  - 预设头像（20 款 WebP + 昵称首字兜底，`avatarId` 范围 0–20 校验）与个人资料弹窗编辑。
  - 主页方案 A：四项核心指标条、按 UTC 日期统计的活动热力图、右侧像素对齐的「语言分布 / 各难度通过（简单/中等/困难）」双栏；不展示底部「提交记录」卡片。
  - 「编辑资料」左侧提供两端半圆的 IOI（蓝）/ ICPC（黄）胶囊开关，**仅在本人主页显示**；与做题页提交栏共享 `localStorage` 默认提交赛制（`modern-oj:editor-judge-mode`），跨标签同步。
  - 主页已解题、尝试过、总提交、通过提交、各难度通过、热力图与语言分布固定为全赛制汇总，不受开关影响；历史提交 `judge_mode` 迁移为 `icpc`，历史 `passed_count` 保留在库但 ICPC 视图不展示。
- **邀请码管理自适应分页**：
  - 复用公共 `Pagination` 组件并接入服务端分页；列表按当前视口剩余高度通过 `ResizeObserver` + `fitPageSize` 自适应每页条数，页头与分页栏固定位置，窗口无纵向滚动条。
  - 窗口高度变化导致每页条数改变时回到第 1 页；创建新邀请码后切回第 1 页并刷新列表；卡片右上角展示邀请码总数。
- **工程与构建修复**：
  - `infra/Dockerfile.web` 构建期将 `favicon.svg` 固定为 `0644` 并自检，避免上下文 `umask` 导致 Nginx 返回 403（`MYOJ-FAVICON-0644`）。
  - `db/migrations/roles.go` 在角色初始化时将初始化账号持有的 `users`、`submissions` 表所有权交给 `oj_migrator`，保证旧库升级到 `00014`/`00015` 的 `ALTER TABLE` 权限。
  - `scripts/verify-judge.py` 拆分为 IOI 全量评测（含分数断言）与 ICPC 短路断言两组真实沙箱验收。
  - 本机 Stable 快照轮换保留最近 3 份有效快照（备份控制器与手册同步更新），文档归档目录与索引整理。

## 2. Dev 验证

- `make check`（`OJ_ISOLATED=1`）退出 0：OpenAPI 契约类型零漂移、ESLint、Prettier、`tsc` 与 `go vet`、Python 测试（`test_local_env.py`、`test_web_dockerfile.py`）、Web Vitest 全量、`go test ./...`、构建与包体积预算全部通过（最重常规页约 `160.5 KiB gzip`，预算 `250 KiB`）。
- Dev 重启后 goose 迁移版本为 `15`，`/api/v1/healthz` 返回 `"version":"1.1.0"`，`/api/v1/readyz` 返回 `{"database":"up","status":"ok"}`。
- 隔离 schema 数据库测试通过：`TestPostgresAppRoleLeastPrivilege`、`TestWorkerModeFinishAndRejudgeReset`、`TestWorkerRoleLeastPrivilege` 在全新 `00001`–`00015` 迁移链上验证三角色最小权限、ICPC 空值落库、IOI 分数落库与重判重置。
- 真实沙箱 `scripts/verify-judge.py` 返回 `ALL_VERDICTS_PASS`：
  - 22 组 IOI 评测（C++20 / Python 3 的 AC、WA、CE、TLE、MLE、RE、OLE、大输出、NUL 字节、float_eps 边界）verdict 全部符合预期，`score` 与逐点明细规则全部通过。
  - ICPC `ac.cpp` 与 `wa.cpp` 实测：AC 跑满但 `passedCount/score/testResults` 为空；WA 提前停止（`1 <= currentCase < totalCount`）且无逐点明细。
- Chromium Playwright 定向回归 **14/14 通过**：`brand.spec.ts`、`submissions-layout.spec.ts`、`submissions-username.spec.ts`、`f0-auth.spec.ts`、`d4-journey.spec.ts`（覆盖 favicon、邀请码创建与注册、个人资料编辑、提交记录九列布局与对齐、题库筛选与真实提交判题）。

## 3. 本机 Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.1.0` 退出 0；发布标签提交 `c6b3635c28225e864f33c4967ebc79d698ab198f`，`../myoj-stable` 为干净的分离 HEAD，精确指向该提交，`release`/`release-revision` 记录一致。
- 发布前快照：`../myoj-runtime/stable/backups/1798046238812777373`，`sha256sum -c SHA256SUMS` 三项全部通过，快照 `revision` 为升级前的 `fa76708`；旧快照已按 3 份上限自动轮换。
- 数据库 goose 从 `13` 升至 `15`（`00014_user_avatar.sql`、`00015_judge_modes.sql` 均成功），`users` 与 `submissions` 表属主已自动转为 `oj_migrator`。
- `:3000` 与 `:8081` 的 `/api/v1/healthz` 均返回 `"version":"1.1.0"`，`/readyz` 数据库就绪，`/favicon.svg` 返回 HTTP 200。
- 管理员登录 200，登出 204 且旧会话返回 401；主页 `stats` 在带/不带 `judgeMode` 时完全一致。
- Stable 真实沙箱提交 P1001：ICPC AC 返回 `passedCount=null`、`score=null`、0 条明细；IOI AC 返回 `score=100`、`passedCount=6`、6 条明细。
- Chromium 实测 `/users/admin` 显示胶囊开关、`/submissions` 显示赛制徽标、`/admin/invitations` 无纵向滚动条。
- 详细执行记录：[`report/2026-12-24/v1_1_0_stable_verification.md`](../report/2026-12-24/v1_1_0_stable_verification.md)。

## 4. 回退与未纳入范围说明

- 本版新增 `00014`、`00015` 两个迁移，数据库版本由 `13` 升至 `15`；`stable-rollback` 规则要求 `db/migrations` 目录完全一致，因此**不支持直接回退到 `v1.0.7`**。如需回退，必须先使用发布前自动生成的快照在隔离环境恢复验证，人工评估业务数据兼容性后执行恢复；禁止自动降级数据库。
- 迁移仅新增可空字段/带默认值字段并放宽 `passed_count` 约束，对线上写入向后兼容；ICPC 模式下的新提交 `passed_count` 为 `NULL`。
- 按负责人确认的 V1.1 范围，本版**不包含**做题计时/训练用时统计、题目级模式配置、跨提交子任务分数合并，也不包含多人比赛、报名与封榜；上述事项留待后续 V1.1.x 或专项版本规划。
- 未推送远程、未改写历史。
