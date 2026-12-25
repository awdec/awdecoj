# 本机 Stable V1.2.2 部署验收记录

- **日期**：2026-12-25
- **范围**：本机 Stable（`http://127.0.0.1:3000` / API `:8081`）与 GitHub 远程推送（`origin` 的 `develop`、`main`、`v1.2.2`）
- **版本**：`v1.2.2`（标签提交 `e96f5d2fb53ec856af13d89e94d57a0415f19351`，功能提交 `e1f69c7`，升级前基线 `v1.2.1` / `da2184cdc30528c394128084dc324f22a1cba96c`）
- **未改动范围**：未改动腾讯云轻量双机（`oj-app` / `oj-judge` 维持 `v1.1.0`）。

## 1. 部署与快照

- 执行 `make stable-deploy VERSION=v1.2.2` 退出 0，总耗时约 21s。
- 发布前自动快照：`../myoj-runtime/stable/backups/1798202894128018442`
  - `sha256sum -c SHA256SUMS`：`db.dump`、`testsets.tar`、`revision` 全部通过；
  - 快照 `revision` 为 `da2184cdc30528c394128084dc324f22a1cba96c`；
  - 已按 3 份保留规则轮换旧快照 `1798046238812777373`。
- `../myoj-stable` 为干净的分离 HEAD，指向 `e96f5d2fb53ec856af13d89e94d57a0415f19351`；`release` 为 `v1.2.2`，`release-revision` 与 HEAD 一致。
- 前端构建与体积预算通过：`entry graph 154.3 KiB gzip`，最重常规页 `admin.problems._id` `162.4 KiB`（预算 `250 KiB`）。

## 2. 数据库与服务核验

- Goose 迁移：无新增迁移，当前版本维持 **`16`**。
- 服务状态：`judge`、`worker`、`api`、`web` 全部 `running`；PostgreSQL 与 Redis 容器均 `healthy`。Dev 环境同步运行中（`http://127.0.0.1:5173`，全部健康）。
- 探针与静态资源：
  - `http://127.0.0.1:3000/api/v1/healthz` → `"status":"ok","version":"1.2.2"`
  - `http://127.0.0.1:8081/api/v1/healthz` → `"status":"ok","version":"1.2.2"`
  - `http://127.0.0.1:3000/api/v1/readyz` → `{"database":"up","status":"ok"}`
  - `http://127.0.0.1:3000/favicon.svg` → `200 image/svg+xml`

## 3. 页面冒烟与 Dev 验收依据

- Stable 访客只读冒烟（`E2E_BASE_URL=http://127.0.0.1:3000 pnpm --dir apps/web test:e2e:chromium info-pages.spec.ts --grep "guest can view changelog"`）：**1/1 passed**（687ms），确认 `/changelog` 展示 `v1.2.2`、`当前基线`、`v1.2.1` 与 `v1.2.0`，`/about` 作者头像加载正常。
- 本轮未在 Stable 写入测试账号、打卡记录或测试提交，保持负责人个人训练库纯净。
- 功能验收在 Dev 完成：`make check OJ_ISOLATED=1` 全通过（含 OpenAPI 契约零漂移、ESLint、Prettier、TypeScript strict、23+3 项 Python 单测、39/39 文件 195 项 Vitest、`go vet`、`go test ./...` 含 `TestV1ReleaseConfigAndVersionParity` 与 6 个 Go 二进制）、`editor-enhancements.spec.ts` **13/13**、`editor-visual-and-behavior.spec.ts` **5/5**、`info-pages.spec.ts` **2/2**、`p0-sticky-editor.spec.ts` **5/5**、`r0-home-and-palette.spec.ts` **3/3**（首轮首页标题居中 `1.032px` 子像素抖动，单独复跑 `Ctrl+K` 用例 **1/1**）。

## 4. 回退说明

- 本版无数据库迁移变更（`db/migrations` 与 `v1.2.1` 完全一致，保持版本 `16`）。
- 如需回退至 `v1.2.1`，在确认业务兼容性后可执行 `make stable-rollback VERSION=v1.2.1`。
