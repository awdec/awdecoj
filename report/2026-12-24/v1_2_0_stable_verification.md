# 本机 Stable V1.2.0 部署验收记录

- **日期**：2026-12-24
- **范围**：本机 Stable（`http://127.0.0.1:3000` / API `:8081`）
- **版本**：`v1.2.0`（标签提交 `2628128c03907cd3464b4b701ee4c18775aee1fc`，升级前基线 `v1.1.0` / `c6b3635c28225e864f33c4967ebc79d698ab198f`）
- **未改动范围**：未推送 GitHub `origin`（维持 `1d2083d`），未改动腾讯云轻量双机（`oj-app` / `oj-judge` 维持 `v1.1.0` / `c6b3635c2822`）。

## 1. 部署与快照

- 执行 `make stable-deploy VERSION=v1.2.0` 退出 0，总耗时约 24s。
- 发布前自动快照：`../myoj-runtime/stable/backups/1798120646340870300`
  - `sha256sum -c SHA256SUMS`：`db.dump`、`testsets.tar`、`revision` 全部通过；
  - 快照 `revision` 为 `c6b3635c28225e864f33c4967ebc79d698ab198f`；
  - 已按 3 份保留规则轮换旧快照 `1797941540006814664`。
- `../myoj-stable` 为干净的分离 HEAD，指向 `2628128c03907cd3464b4b701ee4c18775aee1fc`；`release` 为 `v1.2.0`，`release-revision` 与 HEAD 一致。
- 前端构建与体积预算通过：`entry graph 153.6 KiB gzip`，最重常规页 `admin.problems._id` `161.6 KiB`（预算 `250 KiB`）。

## 2. 数据库迁移与服务核验

- Goose 迁移：`00016_daily_check_ins.sql`（13.94ms）成功执行，当前版本 **`16`**。
- 最小权限核验：`oj_app` 对 `daily_check_ins` 权限为 **`INSERT,SELECT`**（无 UPDATE / DELETE / DDL）。
- 服务状态：`judge`、`worker`、`api`、`web` 全部 `running`；PostgreSQL 与 Redis 容器均 `healthy`。
- 探针与静态资源：
  - `http://127.0.0.1:3000/api/v1/healthz` → `"status":"ok","version":"1.2.0"`
  - `http://127.0.0.1:8081/api/v1/healthz` → `"status":"ok","version":"1.2.0"`
  - `http://127.0.0.1:3000/api/v1/readyz` → `{"database":"up","status":"ok"}`
  - `http://127.0.0.1:3000/favicon.svg` → `200 image/svg+xml`

## 3. 安全与页面冒烟

- `decodeJSONBody` 实时探测（`http://127.0.0.1:8081/api/v1/auth/login`，无副作用）：
  - `application/json` + `null` → `400 invalid_json`（单段 JSON）；
  - `text/plain` → `415 unsupported_media_type`（单段 JSON）；
  - `application/json` + `{...}{}` → `400 invalid_json`（单段 JSON）。
- Chromium 无痕访客核验（`1280×800`）：
  - `/changelog` 展示 `v1.2.0`、`当前基线` 与 `V1.2.0` 副标题；
  - `/about` 展示 `v1.2.0`，作者头像 `awdec` 加载正常（`complete && naturalWidth > 0`），页脚导航可见；
  - 控制台无 `pageerror`。
- 注：本轮未在 Stable 上写入测试账号、打卡记录或测试提交，以保持负责人个人训练库纯净；真实沙箱、并发与重判链路已于同日 Dev 完成验收（见 [v1_2_0_review_and_test.md](v1_2_0_review_and_test.md)）。

## 4. 回退说明

- 数据库已由版本 `15` 升至 `16`，`stable-rollback` 拒绝跨越 `db/migrations` 变更直接回退至 `v1.1.0`。
- 如需回退，必须先用上述 `v1.1.0` 快照在隔离环境演练恢复并人工确认兼容性，禁止自动降级数据库。
