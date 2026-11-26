# V1.0 R0 训练总览首页与命令面板实施报告

- 日期：2026-11-26
- 关联计划：[v1_0_implementation_plan.md](../../ToDoList/2026-11-26/v1_0_implementation_plan.md) §1
- 状态：已完成验收（`make check`、`bundle:budget` 与浏览器 E2E 全部通过）

## 1. 交付内容

1. **训练总览首页 `/`**
   - `apps/web/src/routes/index.tsx` 由重定向改为总览页：问候与日期、个人统计（已解决 / 尝试过 / 提交 / 通过）、继续未完草稿、全站判题脉搏、推荐题单、近期提交。
   - 纯函数（推荐排序、问候语、时间格式化）拆到 `features/home/recommend.ts`，吞吐图计算拆到 `features/home/pulse-math.ts`，便于单测与 Fast Refresh。
   - 草稿通过 `listDrafts`（`features/editor/draft.ts`）从本机 `localStorage` 扫描，按最近编辑排序；损坏、空白、他人或未知语言的键一律跳过。
   - 推荐规则：未做过的题，按简单 → 中等 → 困难。
2. **命令面板（`Ctrl/Cmd + K`）**
   - `components/command-palette.tsx` + `command-palette-items.ts`：搜索题目（复用公开题库接口，只返回公开题）、跳转页面、切换主题；方向键选择、回车执行、`Esc` 关闭；ARIA combobox/listbox 语义。
   - 后台入口只对有对应角色的用户出现。
   - 顶栏新增「首页」导航、「搜索… Ctrl K」按钮，品牌链接指向 `/`。
3. **判题吞吐接口**
   - `GET /api/v1/stats/judge-activity`（需登录）：24 个按整点对齐、含 0 值的小时桶、当前排队数。
   - 迁移 `00011_submission_finished_index.sql`：`submissions (finished_at) WHERE status = 'FINISHED'` 部分索引。
4. **首屏体积门禁**
   - `scripts/check-bundle-budget.mjs` + `pnpm bundle:budget`：入口依赖图 + 任一常规路由 chunk 的 gzip 体积 ≤ 250 KiB，并断言编辑器 chunk 不在首屏引用中。
   - 已接入 CI（`pnpm build` 之后）与 `make build`。
5. **测试**
   - Go：接口返回完整 24 桶的处理器测试；实库测试覆盖分桶、0 值填充、排队计数与窗口回退。
   - Vitest：`listDrafts`、面板过滤、推荐排序、问候语、吞吐图高度与本地时间（新增 10 个用例）。
   - E2E：`tests/e2e/r0-home-and-palette.spec.ts`（总览四块、24 根柱、面板跳页、搜题跳转、切换主题；普通用户看不到后台入口的用例需设置学生账号环境变量）。

## 2. 本次执行的验证

| 检查 | 结果 |
|---|---|
| `sqlc generate`、`go vet ./...`、`go build ./...` | 通过 |
| `REQUIRE_DB_TESTS=1 go test -race -count=1 ./...` | 全部通过 |
| `pnpm contract:check`、`lint`、`format:check`、`typecheck` | 通过（lint 无警告） |
| Vitest | 14 个文件 54 个用例通过 |
| `tsc --noEmit` + `vite build` | 通过 |
| `node scripts/check-bundle-budget.mjs` | 入口依赖图 150.3 KiB gzip；最重常规页 158.5 KiB（`admin.problems._id`）；`BUNDLE_BUDGET_OK` |
| 临时 API 实测 `judge-activity` | 未登录 401；登录后 24 桶、排队 0、近 24 小时 350 次判题 / 184 次 AC、耗时 6 ms |
| 迁移 `00011` | 已应用到开发库 |

临时 API 的日志同时确认了 V0.5 的 Outbox 保留策略生效：启动后清理了 16 条超过 1 小时的已发布事件。

## 3. 设计取舍

- **登录后仍落地 `/problems`**，`/` 通过顶栏「首页」和品牌链接进入。改成登录即进总览需要同步修改既有 E2E 的落地断言，等待确认后单独处理。
- **`/login` 未重做**：V0.3 已交付品牌化登录页，本任务不重复投入。
- **未引入 cmdk 或图表库**：面板用现有 Dialog，吞吐图用原生柱状 SVG/DIV，避免给首屏加依赖。
- **吞吐柱高按平方根缩放**：线性刻度会让空闲时段的柱子完全消失。
- **`Ctrl/Cmd + K` 全局拦截**，在代码编辑器内同样生效，会覆盖 CodeMirror 默认的 `Ctrl+K` 和弦前缀。

## 4. E2E 实测与问题修复记录（2026-11-26 20:35 更新）

- **本轮实测通过**：
  - `pnpm --dir apps/web lint && pnpm --dir apps/web format:check && pnpm --dir apps/web typecheck`：全部通过。
  - `make test-e2e`：**14 passed，1 skipped**（用时 43.8s；包含 `d4-journey` 4 条、`f0-auth` 7 条、`g4-admin-problems`、`h4-rejudge-and-float` 与 `r0-home-and-palette` 主用例；`r0` 的普通用户角色检查因未设置 `OJ_TEST_STUDENT_USERNAME` / `OJ_TEST_STUDENT_PASSWORD` 跳过）。
- **E2E 暴露并同步修复的问题**：
  1. `apps/web/src/components/command-palette.tsx`：切换主题命令 `action-theme` 执行 `toggleTheme` 后未调用 `close()`，导致命令面板保持打开；已补齐 `close()`。
  2. `apps/web/src/features/admin-problems/attempts-drawer.tsx`、`apps/web/src/routes/submissions.$id.tsx`、`apps/web/src/features/submissions/queries.ts`：触发单条重判后立刻打开「历次评测」抽屉时，因新 `attempt` 尚未被 Worker 认领且 SSE 终态未失效 `admin-submission-attempts`，抽屉会停在 `#1` 不轮询；已传入 `isJudging` 保持轮询并在 SSE 终态同步刷新历史尝试。
  3. `tests/e2e/admin-session.ts` 与 `d4`/`g4`/`h4`/`r0`：复用单 worker 的 `admin` 登录态（含 `429` 退避），避免整套 E2E 超出 `AUTH_RATE_IP_PER_MIN=10` 限流；`h4` 末尾自动归档临时题 `PF*`；`d4` 第 2 页分页断言改为校验 `P1007`、`P1008` 顺位而不写死全库总数。
- **待补充项**：上述改动后已复跑 `make check` 全量通过（`contract:check`、`lint`、`format:check`、`typecheck`、`go vet`、Vitest 14 文件 54 用例、`go test ./...`、`vite build`、`BUNDLE_BUDGET_OK`（入口 150.3 KiB / 最重常规页 158.5 KiB）及 4 个 Go 二进制构建）；仅第 15 条普通用户角色用例因未配置学生测试账号变量跳过，可在需要时按需补测。

## 5. 对后续子任务的输入

- R1 的日配额检查可以复用 `00011` 的 `finished_at` 索引。
- 顶栏与总览页都没有使用图表或编辑器依赖，首屏体积仍有约 90 KiB 余量。
