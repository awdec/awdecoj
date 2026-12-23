# V1.1.0 本机 Stable 发布验收记录

- **日期**：2026-12-24
- **版本**：`v1.1.0`（发布标签提交 `c6b3635c28225e864f33c4967ebc79d698ab198f`）
- **上一基线**：`v1.0.7`（`fa7670813905e273df71326a415de5c40bb57232`）
- **发布范围**：本机 Stable（`http://127.0.0.1:3000` / API `:8081`）。未推送远程，未改动腾讯云轻量生产环境（云端仍为独立维护版本）。

## 1. 提交与标签

在 `develop`（基于 `0c691db` 线性前进）上分四笔提交，仅将发布提交 `c6b3635` 打上附注标签 `v1.1.0`：

1. `b3e6a2a`：`docs: archive completed plans and reports and refresh navigation indexes`
2. `00868b0`：`chore(env): rotate local Stable snapshots and ignore local secret files`
3. `96dc99a`：`feat: add ICPC/IOI judge modes, personal profile overhaul, and adaptive invitation pagination`
4. `c6b3635`：`release(v1.1.0): align runtime and contract versions to 1.1.0`

有意未纳入提交的本地文件（保留在开发目录、未跟踪）：
- `generated_images/`（头像候选原图，正式资源已压缩为 `apps/web/public/avatars/*.webp`）。
- `report/2026-12-23/ecnu*`（ECNU 题面/测试包本地数据修复 SQL 与说明，与版本发布无关）。

## 2. 发布前检查与发现的问题修复

- `make check OJ_ISOLATED=1` 通过（首次运行发现 `admin.invitations.tsx` Prettier 格式告警，已修复并复跑全绿）。包体积最重常规页 `160.5 KiB gzip`（预算 `250 KiB`）。
- **验收脚本适配 ICPC 默认模式**：原 `scripts/verify-judge.py` 不传 `judgeMode`，默认落入 ICPC 后所有 verdict 虽全对，但 `passedCount`/`testResults` 断言按旧的“全量记录”口径失败。已修改为 IOI 套件显式传 `judgeMode: "ioi"` 并校验分数，另增 ICPC 套件验证 AC 跑满但不记点数/分数/明细、WA 提前短路。修改后实测返回 `ALL_VERDICTS_PASS`。
- **Dev 角色密码被集成测试覆盖（测试环境隔离问题，非产品代码缺陷）**：在 Dev PG 集群内以独立 schema 运行 `TestPostgresAppRoleLeastPrivilege` / `TestWorkerRoleLeastPrivilege` 时，因 PostgreSQL 角色为集群全局对象，`ProvisionRoles` 将 `oj_app`/`oj_worker` 口令改为测试随机口令，导致 Dev API 连接池重连后报 `password authentication failed`、登录 500。已通过 `migrate -init-roles` 用 Dev 密钥文件重置角色口令并重启 Dev API/Worker 恢复（登录恢复 200，重跑 14/14 E2E 通过）。Stable 为独立 PG 集群，全程未受影响。
- Dev 重启后迁移至 goose `15`，`/api/v1/healthz` 返回 `1.1.0`。
- 隔离 schema 数据库测试（00001–00015 全迁移链）通过：`TestPostgresAppRoleLeastPrivilege`、`TestWorkerModeFinishAndRejudgeReset`、`TestWorkerRoleLeastPrivilege`。
- Chromium Playwright 定向回归 **14/14 通过**（`brand`、`submissions-layout`、`submissions-username`、`f0-auth`、`d4-journey`）。

## 3. Stable 部署与迁移

- 执行命令：`make stable-deploy VERSION=v1.1.0`（退出 0）。
- Stable 分离工作区 `/home/awdec/myoj-stable` 干净（`status --porcelain` 为空）、分离 HEAD 指向 `c6b3635c28225e864f33c4967ebc79d698ab198f`；`release` 为 `v1.1.0`，`release-revision` 与 HEAD 一致。
- 发布前自动快照：`../myoj-runtime/stable/backups/1798046238812777373`
  - `sha256sum -c SHA256SUMS`：`db.dump`、`testsets.tar`、`revision` 全部通过。
  - `revision` 为升级前的 `fa7670813905e273df71326a415de5c40bb57232`。
  - 按新的 3 份轮换规则，旧快照已轮换清理，当前 `backups` 目录保留 3 份有效快照。
- 数据库迁移：`00014_user_avatar.sql`、`00015_judge_modes.sql` 成功应用，goose 最大 `version_id = 15`。
- 角色与表属主：`roles.go` 初始化自动将 `users`、`submissions` 表属主转为 `oj_migrator`（`pg_tables` 实测均为 `oj_migrator`），未扩大 `oj_app` DDL 权限。
- 存量数据兼容：历史 `icpc` 行迁移默认写入 `judge_mode='icpc'`，原 `passed_count` 保留；发布后新增的 ICPC 提交 `passed_count`/`score` 为 `NULL`。
- 端点检查：
  - `http://127.0.0.1:3000/api/v1/healthz` 与 `http://127.0.0.1:8081/api/v1/healthz` 均返回 `"version":"1.1.0"`。
  - `/api/v1/readyz` 返回 `{"database":"up","status":"ok"}`。
  - `/favicon.svg` 返回 HTTP 200，`Content-Type: image/svg+xml`。

## 4. Stable 业务与浏览器验收

- 管理员登录 HTTP 200，`/api/v1/me` 返回 `avatarId: 0`。
- 个人主页统计口径：`/api/v1/users/admin/profile` 与 `?judgeMode=ioi` 返回的 `stats`（`totalSubmissions`、`acceptedSubmissions`、`solvedProblems`、`attemptedProblems`、`solvedByDifficulty`）完全一致。
- 真实沙箱提交（P1001，C++20 `ac.cpp`）：
  - ICPC：verdict `AC`，`judgeMode=icpc`，`passedCount=null`，`score=null`，`currentCase=6/6`，`testResults` 长度 `0`。
  - IOI：verdict `AC`，`judgeMode=ioi`，`passedCount=6`，`score=100`，`currentCase=6/6`，`testResults` 长度 `6`。
  - 注：上述两条验收提交保留在 Stable admin 名下，未做数据库手工清理。
- 登出返回 HTTP 204，随后原会话访问 `/api/v1/me` 返回 401。
- 真实浏览器（Chromium，1440×900）访问 `http://127.0.0.1:3000`：
  - `/users/admin` 本人主页显示 IOI/ICPC 胶囊开关（1 个 `role="switch"`）。
  - `/submissions` 列表正常显示 IOI/ICPC 赛制徽标。
  - `/admin/invitations` 显示正常（当前 Stable 邀请码为 0 条，渲染空态），`scrollHeight = 900` 等于视口高度，无纵向滚动条。

## 5. 回退与后续说明

- 因数据库迁移目录从 `v1.0.7` 增加到 `00015`，**禁止直接执行 `stable-rollback VERSION=v1.0.7`**。确需回退时，先核对 `../myoj-runtime/stable/backups/1798046238812777373` 快照并在隔离环境试恢复，确认业务数据兼容后人工恢复。
- 腾讯云轻量双机仍为 `v1.0.6`（离线包同版本提交），本次未触碰云端服务、证书与备份定时器；若需上线云端，需按 `docs/runbooks/tencent_lighthouse.md` 单独构建发布镜像并评估 `00014`/`00015` 迁移窗口。
