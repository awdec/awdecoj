# V1.0（R0–R4）实施计划

- 关联蓝图：[modern_oj_v0_3_to_v1_0_plan.md](../../../ToDoList/modern_oj_v0_3_to_v1_0_plan.md) §4
- 前置基线：V0.5 已提交（`09c2e24`、`52f1bb7`），验证记录见 [RELEASE_V0_5.md](../../../docs/RELEASE_V0_5.md)
- 制定日期：2026-11-26

## 0. 推进顺序与原则

按 `R0 → R1 → R2 → R3 → R4` 顺序推进，每个子任务独立提交。每项先写验收标准与契约，再写测试，最后实现；涉及用户流程的补 Playwright。V1.0 的迁移统一落在 `00011` 起的编号上。

V0.5 遗留的两项不在本计划范围内重复展开，但会影响 R4 签收：`h4-rejudge-and-float.spec.ts` 修正选择器后尚未重跑；真实 Redis 下的流命令未验证。

## 1. R0 训练总览首页与命令面板

### 1.1 验收标准

1. 登录后访问 `/` 显示个人训练总览，不再重定向；未登录仍被门禁拦到 `/login`。
2. 总览包含四块：个人统计（已解决 / 尝试过 / 提交数 / AC 数）、继续未完草稿、推荐题单、近期提交；以及近 24 小时全站判题吞吐。
3. 草稿只从本机 `localStorage` 读取，不依赖新的服务端存储；没有草稿时显示引导而不是空白。
4. 全局 `Ctrl/Cmd + K` 打开命令面板，可搜索题目、跳转页面、切换主题；支持方向键与回车，`Esc` 关闭；管理员与出题人看到后台入口，普通用户看不到。
5. 新增 `GET /api/v1/stats/judge-activity`（需登录），返回 24 个按小时对齐的桶（含 0 值桶）、当前排队数与窗口大小；契约与前端类型同步。
6. CI 在构建后自动断言常规页首屏核心 JS gzip ≤ 250 KiB，且编辑器 chunk 不在首屏引用中。
7. 新增 E2E `r0-home-and-palette.spec.ts`：登录后经「首页」进入总览、四块内容可见、`Ctrl+K` 搜索并跳题、面板切换主题。

### 1.2 不做

- 登录后默认落地页仍是 `/problems`。改成 `/` 需要同步调整已有 E2E 的落地断言，留待用户确认后单独处理。
- `/login` 的品牌视觉沿用 V0.3 已交付的版本，本任务不重做。
- 不引入 cmdk / 图表库：命令面板与吞吐图用现有 Dialog 与 SVG 实现。

### 1.3 数据与契约

- 迁移 `00011_submission_finished_index.sql`：`submissions (finished_at) WHERE status = 'FINISHED'` 部分索引，供吞吐统计与后续配额扫描使用。
- 新查询：`CountJudgeActivityByHour`、`CountQueuedSubmissions`。
- 新端点：`GET /api/v1/stats/judge-activity` → `{ windowHours, queued, buckets: [{ hour, finished, accepted }] }`。

## 2. R1 防滥用配额与内容安全

### 2.1 验收标准

1. 单用户同时在途（`PENDING/COMPILING/RUNNING/JUDGING`）提交超过上限（默认 3）时返回 `429` 与明确错误码；管理端重判不计入。
2. 单用户日提交配额（默认 200，可配置）超限返回 `429`，按自然日（UTC）重置；与现有 IP/会话限流并存。
3. 题面 Markdown、用户名、昵称、简介、邀请码备注、标签名经过白名单清洗；`javascript:`、`data:`、`vbscript:` 协议与 `<script>`、`on*` 事件在渲染后不存在。
4. 单元测试覆盖协议拦截、事件属性剥离、Markdown 原始 HTML 处理；E2E 在简介中写入攻击样本后个人主页不执行脚本。

### 2.2 契约

- `429` 错误码新增 `in_flight_limit`、`daily_quota_exceeded`，响应头带 `Retry-After`。
- 配置项：`SUBMIT_MAX_IN_FLIGHT`、`SUBMIT_DAILY_QUOTA`。

## 3. R2 最小权限拆分与沙箱复审

1. 迁移/部署脚本创建 `oj_migrator`（DDL）与 `oj_app`、`oj_worker`（最小 DML）；`oj_worker` 对 `users`、`user_sessions`、`invitation_codes` 无任何权限。
2. 集成测试以 `oj_worker` 身份连接，断言读取用户表被数据库拒绝。
3. 独立 Judge VM 的网络禁出站、cgroup v2 内存/PID 炸弹、文件句柄与符号链接逃逸回归，在隔离环境执行并留记录。

## 4. R3 联合备份恢复与告警

1. `scripts/backup-all.sh`：`pg_dump` + 对象存储同步 + 跨介质 SHA-256 清单。
2. `scripts/restore-all.sh`：在空环境恢复并按清单对账，退出码非 0 即失败。
3. `infra/monitoring/alerts.yaml`：队列积压、租约过期、Outbox 未发布、判题错误率告警规则。
4. 在本机完成一次"备份 → 清库 → 恢复 → 对账"演练并写入报告。

## 5. R4 性能基准、跨浏览器回归与签收

1. k6 混合压测（题库、提交、SSE）并记录 p95。
2. Core Web Vitals（LCP ≤ 2.5 s、INP ≤ 200 ms、CLS ≤ 0.1）在真实浏览器实测并留档。
3. Chromium / Firefox / WebKit 回归。
4. 输出 `docs/RELEASE_V1_0.md`，版本号升到 `1.0.0`。

## 6. 进度

- [x] R0 已完成验收（2026-11-26，`make check` 全绿，E2E 14 passed / 1 skipped）——详情见 `archive/report/2026-11-26/v1_0_r0_report.md`
- [x] R1 已完成验收（2026-11-26，Go 单元/实库集成测试、`make test-e2e` 15 passed / 1 skipped、`make verify-concurrency` `CONCURRENCY_PASS`）——详情见 `archive/report/2026-11-26/v1_0_r1_report.md`
- [x] R2 已完成验收（2026-11-26，PostgreSQL 三角色最小权限迁移与实库 `oj_worker`/`oj_app` 权限断言测试、`go-judge` 沙箱红队回归通过）——详情见 `archive/report/2026-11-26/v1_0_r2_report.md`
- [x] R3 已完成验收（2026-11-26，联合备份恢复脚本、跨介质 SHA-256 对账、Prometheus 告警规则与宿主机 `make backup-drill` `BACKUP_DRILL_PASS`）——详情见 `archive/report/2026-11-26/v1_0_r3_report.md`
- [x] R4 已完成验收（2026-11-26，`make check` 全绿、混合+SSE 压测达标、Chromium/Firefox/WebKit 回归 `48 passed / 3 skipped` 与 CWV 实测全部达标，版本号升至 `1.0.0`）——详情见 `archive/report/2026-11-26/v1_0_r4_report.md`与 `docs/RELEASE_V1_0.md`
- [x] **V1.0 终审收尾与正式上线签收（`v1.0.0`）**——详情见 `archive/report/2026-11-26/v1_0_final_acceptance_report.md` 与 `docs/RELEASE_V1_0.md`：
  1. 修复 CI `compose` 任务缺失 `MIGRATOR_DATABASE_URL` / `APP_DATABASE_URL` / `WORKER_DATABASE_URL` 及 `go` 任务未开启 `REQUIRE_REDIS_TESTS=1` 的问题；
  2. 修复生产编排 `infra/compose.prod.app.yaml`（`api` 连接带密码 Redis、补齐 `OBJSTORE_*` 私有对象存储变量、`migrate` 联动 `testset-archive`）及 `infra/Dockerfile.api`（补齐 `testset-archive`、`admin-bootstrap`、`backup-tool` 二进制）；
  3. 修复生产 Nginx `infra/nginx/modern-oj.conf` 对 64 MiB ZIP 测试包上传接口的 `client_max_body_size` / 超时限制，以及 API `handleUploadAdminProblemTestSet` 的 `ResponseController` 读写截止时间；
  4. 同步 `contracts/openapi.yaml` 版本至 `1.0.0`，更新 `AGENTS.md`、`README.md`、`ToDoList/modern_oj_v0_3_to_v1_0_plan.md` 与两份 `docs/runbooks/*.md` 至 V1.0 正式发布基线；
  5. 复跑全量 Go `-race` 实库/沙箱/Redis 测试、`v13 -> v3 -> v13` 迁移回滚演练、`verify-sandbox`、`verify-judge`、`verify-concurrency`、`verify-rejudge`、混合 SSE 压测与跨介质备份对账，出具终审验收报告并创建本地 `v1.0.0` 标签。
