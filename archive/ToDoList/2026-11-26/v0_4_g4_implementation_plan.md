# V0.4 G4 出题工作台实施计划

> 日期：2026-11-26
> 对应规格：`ToDoList/modern_oj_v0_3_to_v1_0_plan.md` §2.3（G4）

## 验收标准

1. 管理端导航与角色守卫：`SiteHeader` 对 `admin` 与 `problem_setter` 展示“出题后台”入口（`/admin/problems`）；`/admin/problems*` 路由对无权普通用户展示“权限不足”，未登录用户仍被全局门禁拦截至 `/login`。
2. 题目列表与新建草稿：`/admin/problems` 支持按关键字与可见性筛选题目；`/admin/problems/new` 支持创建草稿题目（题号、Slug、标题、难度、时间/内存限制、标签管理、Markdown + KaTeX 双栏实时预览）。
3. 出题工作台 `/admin/problems/$id`：
   - Markdown + KaTeX 双栏实时预览，支持保存新不可变版本与查看版本历史；
   - 样例编辑（增删样例/用例并一键生成版本化测试集）与测试集激活状态展示；
   - ZIP 拖拽上传与文件选择，上传后显示测试集版本列表、SHA-256、状态及脱敏清单（`ordinal`、`isSample` 勾选、`inputBytes`/`outputBytes` 与摘要），可设置公开样例并激活测试集；
   - 标程一键验题（选择语言、目标 `READY` 测试集、代码输入，展示总体 verdict、通过数、最大耗时/内存水位与逐点明细，超限时支持轮询结果）；
   - 一键发布（`PUBLIC` / `CONTEST_ONLY`）与归档。
4. 不在 `/problems` 列表页加载 CodeMirror 或 KaTeX 大依赖，保持首屏预算不倒退。
5. 补齐 Vitest 单元测试与 Playwright E2E 回归（创建草稿 → ZIP 上传与样例勾选 → 标程验题 → 发布 → 普通用户做题页验证且不泄露隐藏测试点 → 归档）。

## 实施步骤

1. 扩展 `AuthContext` 的 `canManageProblems`（`admin` / `problem_setter`）与 `SiteHeader` 导航。
2. 新建 `apps/web/src/features/admin-problems/`（`types.ts`、`api.ts`、`api.test.ts`、`problem-editor-workspace.tsx`）。
3. 新增路由 `admin.problems.index.tsx`、`admin.problems.new.tsx`、`admin.problems.$id.tsx`。
4. 编写 Playwright E2E `tests/e2e/g4-admin-problems.spec.ts`。
5. 在宿主机运行 `make contract-check`、`pnpm --dir apps/web build`（生成 `src/routeTree.gen.ts`）、`make check` 与 `make test-e2e` 完成全量验收。
