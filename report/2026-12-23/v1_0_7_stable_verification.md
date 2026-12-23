# V1.0.7 本机 Stable 发布验收记录

- **日期**：2026-12-23
- **版本**：`v1.0.7`（`fa7670813905e273df71326a415de5c40bb57232`）
- **上一基线**：`v1.0.6`（`15dda406b7b01bc239fd0c117bcb426a93dec3d3`；Stable 实际运行同版本提交 `c0201f07e6f3fab2b415e20e327bfb877a11eade`）
- **发布范围**：仅本机 Stable（`http://127.0.0.1:3000`），未推送远程，未部署腾讯云轻量生产环境

## 1. 发布前提交

- `a06c4e7`：`feat(editor): warm WASM formatters, preserve caret, and precompress assets`
- `fa76708`：`release(v1.0.7): add filtered solvedCount and align versions`（打附注标签 `v1.0.7`）
- 工作区中无关的未跟踪文件（`generated_images/`、`myoj_favicon_todo.md`）未纳入提交。

## 2. 检查与回归测试

- `make dev-check`：通过
  - `node scripts/sync-openapi-types.mjs --check`：通过
  - `eslint .` / `prettier --check .` / `tsc --noEmit` / `go vet ./...`：通过
  - Python 单测：`Ran 20 tests in 1.242s`（通过）
  - Vitest：`Test Files 31 passed (31)`、`Tests 140 passed (140)`
  - Go 测试与全部二进制构建：通过
  - `BUNDLE_BUDGET_OK`：最重常规页 `admin.problems._id-BRlHb0iV.js = 158.1 KiB`（预算 `250 KiB`）
- PostgreSQL 集成测试：`TestPostgresListProblemsTagIntersection`（隔离 schema）：PASS（`0.79s`）
- Playwright 三浏览器目标回归：
  - `editor-enhancements.spec.ts`：39 passed（`2.1m`）
  - `d4-journey.spec.ts`：12 passed（`1.3m`）

## 3. 部署与验收

- 命令：`make stable-deploy VERSION=v1.0.7`（退出 0）
- 发布前快照：`/home/awdec/myoj-runtime/stable/backups/1798021160565893042`
  - `sha256sum -c SHA256SUMS`：`db.dump`、`testsets.tar`、`revision` 全部通过
  - `revision`：`c0201f07e6f3fab2b415e20e327bfb877a11eade`
- 数据库迁移：`goose: no migrations to run. current version: 13`
- 服务状态：`make env-status` 显示 `stable v1.0.7 http://127.0.0.1:3000` 及 `dev fa76708 http://127.0.0.1:5173`，`judge`、`worker`、`api`、`web`、`postgres`、`redis` 全部运行/健康
- `../myoj-stable`：`HEAD` 为 `fa7670813905e273df71326a415de5c40bb57232`，工作区干净（分离 HEAD）
- 健康检查：
  - `http://127.0.0.1:8081/api/v1/healthz`：`version: "1.0.7"`
  - `http://127.0.0.1:3000/api/v1/healthz`：`version: "1.0.7"`
  - `http://127.0.0.1:3000/api/v1/readyz`：`{"database":"up","status":"ok"}`
- 认证与 API 校验（未输出口令/Cookie）：
  - 登录 `200` → 登出 `204` → 登出后 `/api/v1/me` 返回 `401`
  - 全量题库：`total=59`、`solvedCount=9`（与全页 `userStatus == "SOLVED"` 统计一致）
  - `tag=ECNU` 筛选：`total=51`、`solvedCount=8`（与全页 `userStatus == "SOLVED"` 统计一致）
- Stable Chromium 实测 UI 文案：
  - 未筛选：`共 59 道题 · 已通过 9 道题`
  - 筛选 `ECNU`：`共 51 道题 · 已通过 8 道题 · 1 个筛选条件`
- 未修改 Stable 数据，未在 Stable 运行 E2E 套件或豁免配额。
