# Modern OJ — V1.2.2 发布验收记录

> 版本基线：`1.2.2`（Git Tag：`v1.2.2`）
>
> 上一基线：`v1.2.1`（发布提交 `da2184cdc30528c394128084dc324f22a1cba96c`）
>
> 发布范围：本机 Stable（`http://127.0.0.1:3000`）与 GitHub 远程（`origin` 的 `develop`、`main`、`v1.2.2`）。本次不改动腾讯云轻量生产双机（`oj-app` / `oj-judge` 维持 `v1.1.0`）。

## 1. 本版交付

- **修复 `Ctrl/⌘+K` 命令面板关闭按钮与 `Esc` 重合**（`apps/web/src/components/command-palette.tsx`、`tests/e2e/r0-home-and-palette.spec.ts`）：
  - 搜索栏容器从 `px-4` 改为 `pr-12 pl-4`，为 `DialogContent` 右上角绝对定位的 `×` 关闭按钮预留空间（与仓库其余 `p-0` 弹窗约定一致），并为 `<kbd>Esc</kbd>` 增加 `shrink-0`。
  - 修复桌面端 `Esc` 与 `×` 完全重合（水平间距从 `-24px` 修正为 `8px`，垂直中心差 `0px`）以及移动端（`390×844`）长关键词延伸至 `×` 下方的问题。
  - 在 `r0-home-and-palette.spec.ts` 补充桌面端 `Esc` 与关闭按钮、移动端输入框与关闭按钮的非重叠间距断言（`>= 4px`）。
- **做题页统一 `72%` 视口比例与编辑器右侧拖拽调宽**（`apps/web/src/routes/__root.tsx`、`apps/web/src/routes/problems.$slug.tsx`、`apps/web/src/features/editor/editor-panel.tsx`、`apps/web/src/features/editor/preferences.ts`）：
  - 放开 `<main>` 在做题页的 `max-w-6xl` 上限（`lg:has-[.problem-workspace]:max-w-none`），做题页默认宽度改为 `lg:w-[min(100%,max(69rem,72vw))]`（下限保持原 `1104px`、单侧留白约 `14%`，使 `1920×1080` 为 `1382px`、`2560×1440` 为 `1843px` 与 `1536px` 笔记本保持一致观感）；顶栏 `SiteHeader` 维持原 `max-w-6xl` 居中。
  - 新增桌面端编辑器外沿右侧拖拽把手（`absolute top-0 -right-3 bottom-0 w-3`，支持鼠标拖拽、键盘 `ArrowLeft`/`ArrowRight` ±24px、`Home` 与双击恢复右侧宽度）。向右拖拽时固定左侧题面位置与宽度，贴到容器右边界即停、不吃掉左边距，调节结果通过 `localStorage`（`modern-oj:workspace-layout`）持久化；视口变窄时渲染按比例缩放防溢出，数据损坏或越界自动回退默认布局。
  - 在编辑器顶部工具栏「自定义代码模板」左侧新增仅桌面端显示的「恢复默认布局」图标按钮（`Columns2`），在中间拉条或右侧宽度偏离默认时启用，一键还原中间分栏比例与右侧宽度。
- **版本与文档对齐**：
  - 同步 `internal/version/version.go`、`apps/web/package.json`、`apps/web/src/lib/app-info.ts`、`contracts/openapi.yaml`、`infra/Dockerfile.{api,worker}`、`apps/web/src/features/info/changelog-data.ts`、`tests/prod_release_config_test.go`、`tests/e2e/info-pages.spec.ts`、`README.md` 与 `AGENTS.md`。

## 2. 功能与发布前验证（Dev）

- **全量门禁 `make check OJ_ISOLATED=1`**（Go `1.27.4`）退出 0：
  - OpenAPI 契约零漂移、ESLint、Prettier、TypeScript strict 全部通过；
  - Python 单测（`23 + 3` 项）、Vitest（**39/39 文件 / 195 项**）、`go vet`、`go test ./...`（含 `TestV1ReleaseConfigAndVersionParity`）全部通过；
  - Web 构建、`BUNDLE_BUDGET_OK`（entry graph `154.3 KiB gzip`，最重常规页 `admin.problems._id` `162.4 KiB` / 预算 `250 KiB`）与 6 个 Go 二进制全部通过。
- **Dev Chromium 端到端回归**：
  - `editor-enhancements.spec.ts`：**13/13 passed**
  - `editor-visual-and-behavior.spec.ts`：**5/5 passed**
  - `info-pages.spec.ts`：**2/2 passed**（确认 `/changelog` 展示 `v1.2.2` 当前基线与 `v1.2.1` 记录）
  - `p0-sticky-editor.spec.ts`：**5/5 passed**（覆盖 `1920×1080` 默认 `72%` 比例、「恢复默认布局」按钮位于「代码模板」左侧、双拉条调节、拖过右边界停下且左侧题面不平移、刷新持久化与一键还原）
  - `r0-home-and-palette.spec.ts`：**3/3 passed**（首轮首页标题居中断言因 `animate-rise` 入场采样出现 `1.032px` vs `<= 1px` 子像素抖动，单独复跑 `Ctrl+K` 用例 **1/1 passed**；其余两项首轮通过）
- **多分辨率 Chromium 视觉核验**：实测 `1536×864`（`1106px`）、`1920×1080`（`1382px`）、`2560×1440`（`1843px`）与 `1024×768` / `1280×600` / `1280×420` / `1440×900` / `390×844` 均无异常溢出；`Ctrl+K` 亮暗桌面及移动端均无重合遮挡。

## 3. 回退与说明

- 本版无数据库迁移变更（`db/migrations` 与 `v1.2.1` 完全一致，保持版本 `16`）。
- 如需回退至 `v1.2.1`，在确认业务兼容性后可执行 `make stable-rollback VERSION=v1.2.1`。
- 本次发布仅同步本机 Stable 并推送 GitHub 远程（`develop`、`main`、`v1.2.2`），未改动云端生产双机。
