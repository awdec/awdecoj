# Modern OJ — V1.2.1 发布验收记录

> 版本基线：`1.2.1`（Git Tag：`v1.2.1`）
>
> 上一基线：`v1.2.0`（发布提交 `2628128c03907cd3464b4b701ee4c18775aee1fc`）
>
> 发布范围：本机 Stable（`http://127.0.0.1:3000`）。本次不推送 GitHub 远程，也不改动腾讯云轻量生产双机（`oj-app` / `oj-judge` 维持 `v1.1.0`）。

## 1. 本版交付

- **题库筛选条件刷新持久化**（`apps/web/src/features/problems/search-params.ts`、`apps/web/src/routes/problems.index.tsx`）：
  - 将 `/problems` 的搜索词 `q`、难度 `difficulty`、标签 `tag` 与分页 `page` 统一写入 URL 搜索参数并做边界校验（`q` ≤ 200 字符、单标签 ≤ 100 字符、标签数 ≤ 100、去重，兼容手输数字/布尔参数，返回显式 `undefined` 键清理非法参数）。
  - 浏览器刷新后保留全部筛选条件并重新请求最新结果（含新题目、通过状态与统计计数变化）；筛选变更重置回第 1 页（省略默认 `page=1`），输入即时同步 URL 避免 300ms 防抖窗口内刷新丢失关键词；外部导航/后退/点顶栏「题库」正常同步或清空筛选。
- **做题页拆分「自定义测试」与取消 `Ctrl/⌘+Enter` 快捷提交**（`code-editor.tsx`、`editor-panel.tsx`、`sample-runner-dialog.tsx`、`problems.$slug.tsx`）：
  - 底部操作栏改为 **`自定义测试` · `运行样例` · `提交代码`**（移动端 390px 下前两项并排、「提交代码」独占整行，保持首屏可达）。
  - 「自定义测试」独立为专用弹窗，点击仅打开供填写/核对 `stdin`（不自动发送请求，节省每分钟 5 次配额）；「运行样例」立即运行全部公开样例且不受自定义输入超 4 KiB 影响；两者独立保存最近结果与错误消息，任一运行或格式化期间两个运行按钮均禁用，仅当前执行项显示转圈与「运行中…」，后台轮询在关闭弹窗后继续。
  - 移除「在线样例自测」弹窗内「运行本题全部公开样例 / 自动比对每个样例的实际输出与期望输出，并展示耗时和内存。」说明卡片及未使用的 `ListChecks` 图标。
  - 取消编辑器 `Ctrl/⌘+Enter` 快捷提交（移除 `onSubmitShortcut`、`Mod-Enter` 提交键位及对应 `aria-keyshortcuts` / 提示），恢复 CodeMirror 默认换行行为。
- **首页每日打卡语录库扩充**（`apps/api/internal/httpserver/check_in.go`）：
  - 保留原有 5 条经典名句顺序与 ID 不变，新增 21 条二次元游戏角色台词（总计 **26 条**，来源统一为 `角色名《作品名》`），覆盖《崩坏：星穹铁道》《原神》《绝区零》《鸣潮》《明日方舟：终末地》《明日方舟》《蔚蓝档案》。
  - 无数据库迁移，已有每日打卡快照不受影响；单测新增 `ID ≤ 60`、`Content ≤ 500`、`Source ≤ 100` 字符长度校验。
- **版本与文档对齐**：
  - 同步 `internal/version/version.go`、`apps/web/package.json`、`apps/web/src/lib/app-info.ts`、`contracts/openapi.yaml`、`infra/Dockerfile.{api,worker}`、`apps/web/src/features/info/changelog-data.ts`、`tests/prod_release_config_test.go`、`tests/e2e/info-pages.spec.ts`、`README.md`、`AGENTS.md`、`docs/runbooks/local-environments.md` 与 `tests/e2e/README.md`。

## 2. 功能与发布前验证（Dev）

- 题库筛选刷新持久化：`pagination-refresh.spec.ts`（Chromium **7/7 passed**）及 `search-params.test.ts` 单测通过。
- 做题页编辑器与自测拆分：`editor-visual-and-behavior.spec.ts`（Chromium **5/5 passed**）、`editor-enhancements.spec.ts`（Chromium 全量 **12/13 passed**；旧用例在格式化中按 `Control+Enter` 因取消快捷提交触发默认换行，调整后定向重跑 **1/1 passed**）及 `code-editor.test.tsx` 单测通过。
- 每日打卡语录库：`go test -v -run 'TestCheckIn|TestDailyCheckIn' ./apps/api/internal/httpserver`（**6/6 PASS**），`make dev-restart` 后 Dev 就绪。
- 全量门禁：`make check OJ_ISOLATED=1` 退出 0：OpenAPI 契约零漂移、ESLint、Prettier、TypeScript strict、Python 单测（23 + 3 项）、Vitest（39 个文件 / 191 项）、`go vet`、`go test ./...`（含 `TestV1ReleaseConfigAndVersionParity` 与 6 项打卡单测）、Web 构建、`BUNDLE_BUDGET_OK`（entry graph `153.8 KiB gzip`，最重常规页 `161.9 KiB` / 预算 `250 KiB`）与 6 个 Go 二进制全部通过。
- 公开页面回归：`info-pages.spec.ts`（Chromium **2/2 passed**，确认 `/changelog` 展示 `v1.2.1` 当前基线与 `v1.2.0` 记录）。

## 3. 回退与说明

- 本版无数据库迁移变更（`db/migrations` 与 `v1.2.0` 完全一致，保持版本 `16`）。
- 如需回退至 `v1.2.0`，在确认业务兼容性后可执行 `make stable-rollback VERSION=v1.2.0`。
- 本次发布仅同步本机 Stable，未推送远程、未改动云端生产双机。
