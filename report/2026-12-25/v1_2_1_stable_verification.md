# 本机 Stable V1.2.1 部署验收记录

- **日期**：2026-12-25
- **范围**：本机 Stable（`http://127.0.0.1:3000` / API `:8081`）
- **版本**：`v1.2.1`（标签提交 `da2184cdc30528c394128084dc324f22a1cba96c`，升级前基线 `v1.2.0` / `2628128c03907cd3464b4b701ee4c18775aee1fc`）
- **未改动范围**：未推送 GitHub `origin`（维持 `origin/develop`=`0f147fd`、`origin/main`=`2628128`），未改动腾讯云轻量双机（`oj-app` / `oj-judge` 维持 `v1.1.0`）。

## 1. 部署与快照

- 执行 `make stable-deploy VERSION=v1.2.1` 退出 0，总耗时约 21s。
- 发布前自动快照：`../myoj-runtime/stable/backups/1798183518432022383`
  - `sha256sum -c SHA256SUMS`：`db.dump`、`testsets.tar`、`revision` 全部通过；
  - 快照 `revision` 为 `2628128c03907cd3464b4b701ee4c18775aee1fc`；
  - 已按 3 份保留规则轮换旧快照 `1798021160565893042`。
- `../myoj-stable` 为干净的分离 HEAD，指向 `da2184cdc30528c394128084dc324f22a1cba96c`；`release` 为 `v1.2.1`，`release-revision` 与 HEAD 一致。
- 前端构建与体积预算通过：`entry graph 153.8 KiB gzip`，最重常规页 `admin.problems._id` `161.9 KiB`（预算 `250 KiB`）。

## 2. 数据库与服务核验

- Goose 迁移：无新增迁移，当前版本维持 **`16`**。
- 服务状态：`judge`、`worker`、`api`、`web` 全部 `running`；PostgreSQL 与 Redis 容器均 `healthy`。Dev 环境同步运行中（`http://127.0.0.1:5173`，全部健康）。
- 探针与静态资源：
  - `http://127.0.0.1:3000/api/v1/healthz` → `"status":"ok","version":"1.2.1"`
  - `http://127.0.0.1:8081/api/v1/healthz` → `"status":"ok","version":"1.2.1"`
  - `http://127.0.0.1:3000/api/v1/readyz` → `{"database":"up","status":"ok"}`
  - `http://127.0.0.1:3000/favicon.svg` → `200 image/svg+xml`

## 3. 页面冒烟与 Dev 验收依据

- Stable 访客只读冒烟（`E2E_BASE_URL=http://127.0.0.1:3000 pnpm --dir apps/web test:e2e:chromium info-pages.spec.ts --grep "guest can view changelog"`）：**1/1 passed**（842ms），确认 `/changelog` 展示 `v1.2.1`、`当前基线` 与 `v1.2.0`，`/about` 作者头像加载正常。
- 本轮未在 Stable 写入测试账号、打卡记录或测试提交，保持负责人个人训练库纯净。
- 功能验收在 Dev 完成：`make check OJ_ISOLATED=1` 全通过（含 `TestV1ReleaseConfigAndVersionParity`、6 项打卡单测、191 项 Vitest、26 项 Python 单测、OpenAPI 契约零漂移与 6 个 Go 二进制）、`pagination-refresh.spec.ts` **7/7**、`editor-visual-and-behavior.spec.ts` **5/5**、`editor-enhancements.spec.ts`（12/13 + 修复旧按键用例后定向 **1/1**）、`info-pages.spec.ts` **2/2**。

## 4. 回退说明

- 本版无数据库迁移变更（`db/migrations` 与 `v1.2.0` 完全一致，保持版本 `16`）。
- 如需回退至 `v1.2.0`，在确认业务兼容性后可执行 `make stable-rollback VERSION=v1.2.0`。
