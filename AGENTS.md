# AGENTS.md

本文件是 AI Agent 与人类贡献者在 Modern OJ 仓库中的协作约定。开始任何任务前，先阅读：

1. `ToDoList/modern_oj_v0_3_to_v1_0_plan.md`（V0.3–V1.0 小版本规划任务书，当前演进蓝图）
2. `ToDoList/modern_oj_v0_2_spec.md`（V0.2 实施规格，已完成）
3. `ToDoList/modern_oj_demo_v0_1_spec.md`（Demo V0.1 基线规格，已完成）
4. `ToDoList/modern_oj_roadmap_v1.md`（长期架构与冻结决策）
5. `docs/RELEASE_V1_0_7.md`、`docs/RELEASE_V1_0_6.md`、`docs/RELEASE_V1_0_5.md`、`docs/RELEASE_V1_0_4.md`、`docs/RELEASE_V1_0_3.md`、`docs/RELEASE_V1_0_1.md`、`docs/RELEASE_V1_0.md`、`docs/RELEASE_V0_5.md`、`docs/RELEASE_V0_4.md`、`docs/RELEASE_V0_3.md`、`docs/RELEASE_V0_2.md` 与 `docs/DEMO_V0_1.md`（阶段验收记录）

## 本机 Stable 与 Dev

- 从开发目录工作，先看 [双环境运行手册](docs/runbooks/local-environments.md)。日常开发、调试及自动化测试仅针对 Dev。使用 `make dev-check`、`make dev-verify`，不将测试地址、开发凭据或队列指向 Stable。
- Dev 数据防膨胀约定：多轮 `make dev-verify` / `make verify-rejudge` / `make test-e2e` 会累积大量 `P1001` 历史提交（导致整题重判耗时滚雪球）与 E2E 临时题目/账号/测试包；验收后或 `P1001` 提交明显超过 100 条时，执行 `make dev-prune` 裁剪 Dev 历史冗余数据（保留种子题、`VF001`、手工数据及 `P1001` 最近 99 条已完成提交以复用重判门槛），严禁对 Stable 执行。
- 测试配额约定：需要真实提交的 Dev 自动化测试不受每日提交配额限制。执行完整验收时使用 `OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify`，仅本轮 Dev API 临时设置 `SUBMIT_DAILY_QUOTA=0`；必须保留频率和在途并发限制，结束时立即恢复原配置并确认 API 就绪。该豁免仅限 Dev 测试，不得用于 Stable、生产或产品默认配置。
- Stable 由项目负责人使用。功能验收通过后，获得明确发布授权再执行 `make stable-deploy VERSION=...`。未经授权不修改、停止、重置 Stable，不切换其版本，也不在稳定工作区执行开发命令。
- 运行数据和凭据保存在仓库外，不记录到 Git、测试输出或报告。涉及恢复、重置或版本回退，先核对环境及备份。数据库迁移存在差异时禁止自动降级。

## 当前阶段

Demo V0.1（D0–D4）、Controlled Beta **V0.2（E0–E4）**、**V0.3（F0–F4）**、**V0.4（G0–G4）**、**V0.5（H0–H4）** 与首个正式大版本 **V1.0（R0–R4，`v1.0.0`）** 均已完成验收，当前发布基线为 **V1.0.7（`v1.0.7`）**，**V1.1 暂停**：
- **V0.3（F0–F4，已完成）**：全站登录门禁（未登录一律拦截至 `/login`）、邀请码注册（邮箱选填）、可吊销会话、历史匿名提交统一归档至 `admin`、RBAC + 审计日志、个人主页
- **V0.4（G0–G4，已完成）**：S3/MinIO 与本地 `file://` 私有测试包、Worker CAS 缓存、ZIP 安全上传、题目不可变版本化、可视化出题工作台 `/admin/problems` 与 `go-judge` 标程验题（详见 `docs/RELEASE_V0_4.md`）
- **V0.5（H0–H4，已完成）**：Outbox + Redis Streams 分级队列（`contest > realtime > rejudge`）、单条/整题重判、历次评测留痕 `judge_attempts`、`float_eps` 比较器、`/admin/rejudge` 与 `/admin/system`（详见 `docs/RELEASE_V0_5.md`）
- **V1.0（R0–R4，已完成验收 · `v1.0.0`）**：训练总览首页 `/`、`Ctrl/Cmd + K` 命令面板、`GET /api/v1/stats/judge-activity`、首屏体积门禁（`≤ 250 KiB gzip`）、单用户在途/日提交配额与前后端白名单 XSS 清洗、PostgreSQL 三角色最小权限拆分（`oj_migrator` / `oj_app` / `oj_worker`）与 `go-judge` 红队回归、PostgreSQL + 对象存储跨介质 SHA-256 联合备份恢复演练与 Prometheus 告警规则、混合负载压测与三浏览器 Core Web Vitals 达标签收（详见 `docs/RELEASE_V1_0.md` 与 `ToDoList/2026-11-26/v1_0_implementation_plan.md`）
- **V1.0.1（P0 · `v1.0.1`）**：本机双环境与会话隔离、题库多标签筛选与动态分页、编辑器/首页/提交流程修复、提交及样例运行写入时可见性加固、本机最小权限迁移与目标配置发布（详见 `docs/RELEASE_V1_0_1.md` 与 `report/2026-12-22/v1_0_1_stable_verification.md`）
- **V1.0.2（`v1.0.2`）**：私有题面图片上传、重编码与元数据清理、出题人/管理员预览、公开题面按 slug 鉴权及联合备份摘要校验（详见 `docs/runbooks/local-environments.md` 与 `report/2026-12-22/statement_images_review.md`）
- **V1.0.3（`v1.0.3`）**：做题页桌面端编辑器列吸附、题面随页面滚动、矮视口下提交按钮保持可见，移动端布局不变（详见 `docs/RELEASE_V1_0_3.md` 与 `report/2026-12-22/v1_0_3_stable_verification.md`）
- **V1.0.4（`v1.0.4`）**：做题页桌面端整页不滚动、左侧题面独立滚动，右侧编辑器与上方时空限制从分隔条起固定；极矮视口仅编辑器区域滚动，移动端布局不变（详见 `docs/RELEASE_V1_0_4.md` 与 `report/2026-12-22/v1_0_4_stable_verification.md`）
- **V1.0.5（`v1.0.5`）**：题库列表改为内联自适应题号胶囊与左侧三态圆圈图标（移除重复「已通过/尝试中」文案）、移除做题页分栏提示小字，每日提交配额按角色分级（普通用户 200 / 出题人 500 / 管理员 2000）（详见 `docs/RELEASE_V1_0_5.md` 与 `report/2026-12-22/v1_0_5_stable_verification.md`）
- **V1.0.6（`v1.0.6`）**：标签按来源/年份/算法采用黄/蓝/绿色，保留 ECNU 年份与来源标签并移除当前题面「题目来源」；编辑器增加竞赛补全、Ctrl/⌘+S 的 WASM 格式化与草稿保存及浏览器本机自定义模板；题库移除重复筛选芯片和页码文字；提交记录改为九列对齐表格并增加提交用户列、详情标识与用户名搜索；修复 dev-prune 对 cases 对象的保留（详见 `docs/RELEASE_V1_0_6.md` 与 `report/2026-12-22/v1_0_6_stable_verification.md`）
- **V1.0.7（当前基线 · `v1.0.7` · V1.1 前收官版）**：统一 Modern M 品牌图标与做题页编辑器视觉/高频交互修复（补全提示词替换、模板与保存队列竞态修复、移动端懒加载与吸底操作区等），增加 WASM 等静态资源预压缩与 `gzip_static` 按需分发、格式化器按焦点/悬停/切换语言预热、`Ctrl/⌘+S` 格式化后保持光标位置与单步撤销，以及题库筛选摘要展示当前筛选结果已通过题数（`solvedCount`）（详见 `docs/RELEASE_V1_0_7.md` 与 `report/2026-12-23/v1_0_7_stable_verification.md`）
- **V1.1（下一阶段，当前暂停）**：ICPC 比赛系统与封榜榜单（已在 V0.4/V0.5 预留 `CONTEST_ONLY`、`contest_id`、`judge.contest` 优先级与重判观察者钩子）

D3 已接入真实 Judge Worker 与 go-judge，提交由沙箱真实编译运行。go-judge 仅允许绑定回环地址/内网；不得用假 verdict、跳过沙箱或直接执行用户源码替代判题链路。

## 冻结的技术与架构决策

- Web：React 19 + TypeScript strict + Vite + TanStack Router（文件路由）+ TanStack Query
- UI：Tailwind CSS 4 + shadcn/ui 风格组件 + Lucide；Motion 是唯一默认 JS 动画系统
- 编辑器：CodeMirror 6，按路由懒加载
- API：Go + chi，模块化单体，单 Go module
- 数据：PostgreSQL + pgx + sqlc + goose
- 判题：独立 Go Judge Worker + criyle/go-judge
- 本地依赖：Docker Compose；开发与生产环境统一为原生 Ubuntu / Linux（无需考虑 WSL2 兼容）

未经用户书面决策，不得替换为 Next.js、Node 后端、Prisma、Redis Streams 之外的队列、Kubernetes 或微服务拆分。架构变更必须写 ADR 并获得确认。

## 目录所有权与边界

| 路径 | 职责 | 禁止 |
|---|---|---|
| `apps/web/` | 展示、交互、草稿、远程数据缓存 | 接触隐藏测试数据；在页面组件内写 SQL/判题逻辑 |
| `apps/api/` | 鉴权、题库、提交、限流、公开 API | 编译或运行用户代码；直接调用 shell |
| `services/judge-worker/` | 认领任务、调用沙箱、写回 verdict | 向公网暴露；绕开沙箱；伪造结果 |
| `db/` | 迁移、查询、种子数据 | 把隐藏测试点写进前端或公开 fixtures |
| `infra/` | 本地依赖与部署配置 | 将 go-judge 端口暴露公网；照搬 `--privileged` 生产方案 |
| `tests/` | 单元、集成、E2E、判题夹具 | 用假 verdict 替代真实执行 |

## 必须遵守的安全红线

1. API 进程**绝不**执行用户代码，包括 `exec.Command("sh", "-c", source)` 等任何形式。
2. 所有不可信代码只在受限 go-judge 环境中编译运行；Judge 仅经内网访问。
3. 隐藏测试点的输入/输出不得出现在公开 API 响应、日志、前端产物或错误信息中。
4. 代码长度、输入体积、编译/运行时间、内存、进程数、输出大小、请求速率都必须有限制。
5. 编译器日志与用户输出必须去敏、截断、转义后展示。
6. 严禁硬编码 verdict 或跳过真实判题；D2 起不得再引入 Mock verdict。
7. 不提交真实凭据、生产密钥、宿主机路径或私有测试数据。
8. 会话 Cookie 的原始 token 不得写入数据库或日志；数据库只存 SHA-256 摘要。
9. Demo 默认只允许本地/受控环境使用，正式公开前必须完成隔离与安全评审。

## 开发流程

每项功能按以下顺序：

1. 写清验收标准（对应规格章节）
2. 确定数据模型 / API 契约变更
3. 先写测试（Go test / Vitest / Playwright）
4. 实现最小改动
5. 运行 `make check` 或对应子集
6. 同步文档与迁移；涉及用户流程补 E2E

小步提交，不混合无关重构。不要为了“顺手”升级整个技术栈。

## 工作计划与工作报告存放约定

- **工作计划**（任务拆解、修复计划、实施方案等）一律放在 `ToDoList/` 下；**工作报告**（审查报告、验收记录、修复总结、测试结果等）一律放在 `report/` 下。
- 每天产生的文件放入以**当天日期**命名的子文件夹，格式 `YYYY-MM-DD`，例如 `ToDoList/2026-11-26/v0_3_fix_plan.md`、`report/2026-11-26/v0_3_review.md`；当天文件夹不存在时先创建。
- 文件名使用英文小写 + 下划线，内容使用中文；同一天同主题的文件追加更新，不重复新建。
- 已有的长期规格与路线图（`ToDoList/modern_oj_*.md`）保持原位，不迁入日期目录；`docs/` 仍只放正式发布/运行手册类文档。

## 代码规范

- TypeScript `strict`，禁止 `any` 逃避类型；API 响应必须有明确类型或运行时校验。
- Go 错误显式处理，使用 `fmt.Errorf("...: %w", err)` 包装；日志结构化。
- 前端组件使用 `@/` 别名；`src/components/ui/` 放基础组件，业务组件按 feature 归类。
- 文件路由由 `@tanstack/router-plugin` 生成 `src/routeTree.gen.ts`；**不要手改生成文件**，改动路由后重新构建并提交生成结果。
- 数据库变更必须新增 goose migration，不改写已应用迁移；查询用 sqlc 参数化。
- `internal/store/db/` 是 sqlc 生成代码，**不要手改**；修改 `db/queries/*.sql` 后运行 `sqlc generate`。
- 隐藏测试点只能通过迁移/种子进入数据库，不得出现在前端 Mock、公开 API 或仓库 fixtures 中。
- Judge Worker 使用 `FOR UPDATE SKIP LOCKED` 认领、租约续期与 `claim_token` 条件写回；修改这些逻辑必须补并发/恢复测试。
- 注释解释“为什么”，不复述代码；文档与 UI 使用中文，代码标识符使用英文。

## 构建与验证

```bash
make setup        # 首次
make migrate      # 应用 goose 迁移并幂等归档 legacy 测试集（make dev 会自动执行）
make check        # lint + format check + typecheck + test + build
make env-init     # 首次配置 Stable 分离工作区和 Dev 分支
make dev          # 本地 Dev 后台联调
```

提交前至少：

- Web 改动：`pnpm --dir apps/web lint && pnpm --dir apps/web typecheck && pnpm --dir apps/web test && pnpm --dir apps/web build && pnpm --dir apps/web bundle:budget`
- Go 改动：`go vet ./... && go test ./... && go build ./...`
- 数据库改动：`make migrate` 在空库可成功执行；`sqlc generate` 无未提交差异。
- 判题改动：启动完整 dev 环境后运行 `make verify-judge`，断言 AC/WA/CE/TLE/MLE/RE 及大产物、JSON 转义输出边界全部为真实结果（含 `float_eps` 比较器夹具）。
- 队列/重判改动：额外运行 `make verify-rejudge`，断言整题重判积压期间实时提交延迟在预算内且批次完整结束。
- 沙箱/权限/备份改动：按需运行 `make verify-sandbox`、`make db-init-roles` 与 `make backup-drill`。
- Web 端到端：`make test-e2e`；提交/队列改动额外运行 `make verify-concurrency`。
- 涉及提交/判题：补集成测试与真实 verdict 验证，不得只看退出码。

## 依赖与资产

- 新依赖必须说明用途、许可证、维护状态与包体积影响。
- 不在题库列表页加载 CodeMirror、图表或特效大依赖。
- 引入 React Bits / Aceternity UI / Magic UI 时只复制需要的组件，不整库安装。
- 尊重 `prefers-reduced-motion`，动画不得阻塞输入。

## Git 与产物

- 提交 `pnpm-lock.yaml`、`go.sum`、`src/routeTree.gen.ts`。
- 不提交 `node_modules/`、`dist/`、`bin/`、`.env`、日志与本地运行时数据。
- 不执行 `git add -A` 盲提交；先检查 `git status`，排除本地环境文件与无关删除。
- 未经用户明确授权，不推送远程、不改写历史。

## 完成定义

一项任务只有在以下条件全部满足时才算完成：

- 对应验收标准可复现地通过
- `make check` 通过
- 新增行为有测试覆盖
- 错误路径与安全边界已考虑
- 文档、迁移、契约同步更新
- 没有留下假数据、TODO 式占位 verdict 或未说明的已知缺陷
