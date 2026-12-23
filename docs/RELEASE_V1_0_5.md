# Modern OJ — V1.0.5 发布验收记录

> 版本基线：`1.0.5`（Git Tag：`v1.0.5`）
>
> 发布提交：`16bcc2771ace9bf50da24797f33b722fc2361531`
>
> 上一基线：`v1.0.4` / `ffdec55cee97a55ccf352b914f9b3b17937d01fa`
>
> 发布范围：仅本机 Stable（`http://127.0.0.1:3000`），未部署生产环境
>
> 详细执行记录：[`archive/report/2026-12-22/v1_0_5_stable_verification.md`](../archive/report/2026-12-22/v1_0_5_stable_verification.md)

## 1. 本版交付

- 题库列表（`/problems`）重新设计题目 ID 展示：移除固定 `44px × 44px` 正方形方框，改为标题行内联自适应等宽胶囊（`max-w-28 sm:max-w-44`，超长自动省略并保留完整 `title` 提示），解决长题号溢出方框问题。
- 题库列表左侧状态图标升级为无嵌套单层三态圆圈（未尝试浅灰虚线空圆 / 尝试中琥珀黄半满进度圆 `◐` / 已通过翠绿对勾 `✓`），移除标题行右侧重复的「已通过」「尝试中」可见文案（保留无障碍 `sr-only` 与悬停提示），并同步更新题库骨架屏。
- 清理做题页（`/problems/$slug`）左侧题面卡片底部的分栏操作提示小字。
- 每日提交配额支持按角色分级：普通用户默认 `200`（`SUBMIT_DAILY_QUOTA`）、出题人默认 `500`（`SUBMIT_DAILY_QUOTA_PROBLEM_SETTER`）、管理员默认 `2000`（`SUBMIT_DAILY_QUOTA_ADMIN`），多角色取最高角色配额；保留 `SUBMIT_DAILY_QUOTA=0` 全局豁免兼容语义，并同步生产 Compose 与安全手册。
- Go、Web、OpenAPI 及 API/Worker Dockerfile 版本均对齐 `1.0.5`。相对 `v1.0.4` 没有数据库 migration，也没有 Judge Worker 判题或沙箱逻辑变更。

## 2. Dev 验证

- 精确发布候选 `16bcc27` 的 `make env-doctor` 全部 OK，`make dev-check` 退出 0：17 项本机环境测试、23 个 Web 测试文件共 81 项、Go vet/test、契约与格式检查、全部 6 个二进制构建通过；`BUNDLE_BUDGET_OK`，最重常规页 `157.8 KiB gzip`（预算 `250 KiB`）。
- 重建重启 Dev 后执行 `OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify`，退出 0：
  - PostgreSQL 写入可见性、多标签交集及备份对象同步测试通过（`9.794s` + `2.868s`）。
  - `verify-judge` 通过 `ALL_VERDICTS_PASS`；`verify-concurrency` 10/10 并发 AC 通过 `CONCURRENCY_PASS`。
  - `verify-rejudge` 批次 `fc8f9ac4` 完成 `613/613`（1356.5s），全部实时样本 AC 且延迟在 `16.11s` 预算内，`REJUDGE_PRIORITY_PASS`。
  - Playwright 三浏览器全量回归 **63/63 通过（3.9m）**；最大 LCP `1254ms`、INP `80ms`、CLS `0.0037`，均在门禁内。
- Dev 临时每日配额豁免仅用于本轮测试，结束日志已确认「Dev API 已按原配置恢复并就绪」；Stable 配额从未修改。

## 3. Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.0.5`，退出 0；Web、API、Worker、go-judge 均运行，`/api/v1/healthz` 返回 `"version":"1.0.5"`。
- 发布前快照：`../myoj-runtime/stable/backups/1797918507887082720`。独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部通过；快照 revision 为上一基线 `ffdec55cee97a55ccf352b914f9b3b17937d01fa`。
- 数据库 goose 保持版本 `13`，无新增迁移；测试集归档和 admin bootstrap 均幂等完成。
- 通过 Nginx 入口验证 admin 登录 HTTP 200；题库总计 59 题，历史记录读取正常。
- 真实 C++20 提交 `adb7b1c9-5d07-44a6-8428-e464fabdddfb` 返回 **FINISHED / AC，6/6 测试点通过**（`2ms`、`788KiB`），随后已出现在提交历史中（历史总数 `3 → 4`）。未豁免 Stable 配额。
- Stable 前端产物核对确认已移除分栏提示小字并包含新版题库三态图标与题号胶囊。

## 4. 回退与已知边界

- `v1.0.4..v1.0.5` 的 `db/migrations` 与 `services/judge-worker` 均无差异。确需回退时，先人工确认业务数据兼容性，再按双环境手册评估 `make stable-rollback VERSION=v1.0.4`；不要直接用旧数据库覆盖新库。
- 本机双环境共享 OS 账号，仅限回环受控使用，不等同生产隔离。生产发布仍需单独授权并执行生产编排与安全验收。
- 未推送远程，未改写历史，未部署生产环境；V1.1 ICPC 比赛系统继续暂停。
