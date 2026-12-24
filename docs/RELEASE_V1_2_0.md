# Modern OJ — V1.2.0 发布验收记录

> 版本基线：`1.2.0`（Git Tag：`v1.2.0`）
>
> 上一基线：`v1.1.0`（发布提交 `c6b3635c28225e864f33c4967ebc79d698ab198f`）
>
> 发布范围：本机 Stable（`http://127.0.0.1:3000`）。本次不推送 GitHub 远程，也不改动腾讯云轻量生产双机（`oj-app` / `oj-judge` 维持 `v1.1.0`）。

## 1. 本版交付

- **首页每日打卡**（迁移 `00016_daily_check_ins.sql`）：
  - 首页第一行右侧替换为「每日打卡」，展示总打卡天数、连续打卡天数、无底框书法「今日运势：吉/大吉/凶/大凶」与语录快照；移除「继续未完草稿」卡片（编辑器本机草稿自动保存不受影响）。
  - 签结果权重固定 `0.1 / 0.2 / 0.4 / 0.3`（加密随机数），语录 5 条等概率抽取；接口为 `GET / POST /api/v1/me/check-in`，合并按用户 30 次/分钟限流，`Cache-Control: private, no-store`，`oj_app` 仅获 `SELECT, INSERT` 最小权限。
  - API 内嵌 Go `time/tzdata` 且日期按 `YYYY-MM-DD` 读写，不受精简镜像时区文件与 PostgreSQL `DateStyle` 影响。
  - 零迁移防刷与幂等：已有精确日期重放优先返回原签；不同日期但落在请求时区同一本地日的记录返回 `409 already_checked_in`；`POST` 成功后即使二次 `GET` 失败仍保留当日结果，`409` 状态禁用重试按钮并提示明天再来。
  - `apps/api/cmd/backup-tool/main.go` 核心表清单补入 `daily_check_ins`。
- **管理后台主控页、用户下拉与入场转场**：
  - 新增 `/admin` 主控页，聚合导航至出题后台、重判中心、队列监控与邀请码管理；管理区顶栏精简为「首页 + 管理后台」。
  - 顶栏用户下拉适配亮暗主题，桌面端与「头像 + 用户名」等宽；全员首项「个人中心」，管理员与出题员次项「管理后台」；补充 `Escape` 焦点归还触发器与登出 `aria-label`。
  - 个人中心与管理后台接入尊重 `prefers-reduced-motion` 的 Motion 入场转场。
- **公开页面与体验收口**：
  - 新增公开路由 `/changelog`（更新日志，支持版本类型筛选，副标题引用 `APP_VERSION`）与 `/about`（关于 Modern OJ、作者简介与头像 `author-avatar.jpg`、网站功能与技术栈），补充精简 `SiteFooter`（做题工作台隐藏）与 `Ctrl/Cmd + K` 命令面板入口。
  - 移除做题页编辑器下方 ICPC / IOI 赛制切换，仅保留个人主页本人可见的胶囊开关；做题页提交继续读取本机赛制偏好。
  - 提交记录页改为按题号（`problemQuery`）精确忽略大小写匹配；保留 `problemSlug` 参数兼容做题页历史提交。
  - 全部 6 个分页视图（题库、提交记录、做题页历史提交、出题后台、邀请码、重判批次）通过 URL 搜索参数实现刷新保页，统一 `MAX_PAGE_PARAM = 1_000_000`、显式 `undefined` 覆盖原始非法参数、越界页码自动回退与显式 `isError` 错误态。
  - 首页改为仅桌面端 `lg:has-[.home-dashboard]:h-dvh lg:has-[.home-dashboard]:min-h-[840px]`，解决 1280×720 与 375×667 严重裁切；优化 375px 顶栏导航内边距消除「提交记录」截断。
- **安全与回归修复**：
  - `decodeJSONBody[T]` 修复 415 与尾随 JSON 返回 `nil` 导致 14 个写接口继续执行并输出双段 JSON 的阻塞缺陷；通过解码二级指针拦截顶层 `null`，第二次 `Decode` 补充 `*http.MaxBytesError` → 413。
  - 修复题库缩放 `ResizeObserver` 与异步 `navigate` 竞态导致的锚点丢失（`pendingPageRef`）；移除 `register.tsx` 重复跳转由 `AuthGuard` 统一 `replace: true` 重定向。
  - `scripts/check-bundle-budget.mjs` 纳入 `about`、`changelog` 路由；删除未引用且权限为 `0600` 的重复文件 `apps/web/src/assets/logo.jpg`（重命名为 `author-avatar.jpg` `0644`）。
  - 契约 `contracts/openapi.yaml` 补录打卡 `409` / `413` 响应并同步类型。

## 2. 功能与发布前验证（Dev）

- 审查与两轮修复记录见 [`report/2026-12-24/v1_2_0_review_and_test.md`](../report/2026-12-24/v1_2_0_review_and_test.md)。
- `make check`（`OJ_ISOLATED=1`）退出 0：OpenAPI 契约零漂移、ESLint、Prettier、TypeScript strict、Vitest 全量、Python 单测、`go vet`、`go test ./...`、Web 构建、`BUNDLE_BUDGET_OK`（预算 `250 KiB`）与 6 个 Go 二进制全部通过。
- 隔离 schema PostgreSQL `-race` 回归：`TestPostgresDailyCheckInConcurrencyStreakAndIsolation`（全 DateStyle）与 `TestPostgresDailyCheckInTimezoneReplay` 通过。
- 实时 HTTP 探测：`/api/v1/auth/login` 对 `null`、`text/plain` 与尾随 JSON 分别返回干净单段 400 / 415 / 400 JSON 错误。
- 真实沙箱链路：`verify-judge`（`ALL_VERDICTS_PASS`）、`verify-concurrency`（`CONCURRENCY_PASS`）、`verify-rejudge`（`REJUDGE_PRIORITY_PASS`）与三浏览器受影响 E2E 回归（Chromium / Firefox / WebKit）全部通过。

## 3. 回退与说明

- 本版新增迁移 `00016_daily_check_ins.sql`，数据库版本由 `15` 升至 `16`；`stable-rollback` 要求 `db/migrations` 完全一致，因此**不支持直接回退到 `v1.1.0`**。如需回退，请使用发布前自动生成的快照在隔离环境演练恢复，禁止自动降级数据库。
- 迁移仅新建 `daily_check_ins` 表并授予 `oj_app` `SELECT, INSERT`，不改变既有表结构。
- 本次发布仅同步本机 Stable，未推送远程、未改动云端生产双机。
