# Modern OJ — V1.0.1 发布验收记录

> 版本基线：`1.0.1`（Git Tag：`v1.0.1`）
> 发布提交：`e617eb1f2ee65ff8618144a599df6b006106b8a0`
> 上一基线：`v1.0.0` / `ed8c3f1c87a955bf17b07d77dfb1f94675f20ec2`
> 发布范围：仅本机 Stable（`http://127.0.0.1:3000`），未部署生产环境
> 详细执行记录：[`archive/report/2026-12-22/v1_0_1_stable_verification.md`](../archive/report/2026-12-22/v1_0_1_stable_verification.md)

## 1. 本版交付

- 题库支持重复 `tag` 的 AND 交集筛选、标签计数、动态分页，Web、API、OpenAPI 与生成类型同步更新；题库卡片不再在悬停或聚焦时预取题面。
- 正式提交和样例运行在写入时复核 `published = TRUE` 与 `visibility = 'PUBLIC'`，并与归档、转比赛专用更新互斥；不可见时返回既有 `404`，不残留任务或 Outbox。
- 修正个人主页 heatmap、语言统计的 JSON 字段名，隔离本机 Dev/Stable 会话 Cookie。
- 完善编辑器、训练总览、判题脉搏、提交详情及管理页面。
- 新增回环专用双环境编排；仅角色初始化使用引导账号，迁移和测试集归档使用 `oj_migrator`，admin 引导使用 `oj_app`，API/Worker 分别使用 `oj_app` / `oj_worker`。目标检出自带本机 Compose/Nginx 配置时读取目标配置。
- Go、Web、OpenAPI 及 API/Worker Dockerfile 版本均对齐 `1.0.1`。本版没有数据库 migration，也没有 Judge Worker 判题或沙箱逻辑变更。

## 2. Dev 验证

- 最终 `make dev-check` 退出 0：15 项本机环境测试、22 个 Web 测试文件共 75 项、Go vet/test、构建及契约检查通过；`BUNDLE_BUDGET_OK`，最重常规页 `157.7 KiB gzip`（预算 `250 KiB`）。
- `sqlc generate` 与 OpenAPI TypeScript 生成连续执行无漂移。
- 真实 PostgreSQL 回归覆盖 6 组写入可见性并发场景，以及多标签空值、重复值、交集、计数去重、分页和可见性过滤。
- 最终 `make dev-verify` 退出 0：`ALL_VERDICTS_PASS`、10 路并发 `CONCURRENCY_PASS`；重判 `214/214`，34 条实时提交全部 AC，最大延迟 `6.29s`（预算 `9.28s`）；三浏览器 `51 passed (3.4m)`。
- 本轮 CWV 实测最大 LCP `1244ms`、INP `96ms`、CLS `0.0037`，均在门禁内。
- 首次重判受 Dev 原有每日配额限制而中止。经明确授权仅临时设置 Dev 运行时 `SUBMIT_DAILY_QUOTA=0`，等待上一批任务排空后重跑；验证通过后立即逐字恢复原配置并重启 API，`readyz` 通过。Stable 从未修改配额，产品默认值没有改变。

## 3. Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.0.1`，退出 0；Web、API、Worker、go-judge 均运行，`/api/v1/healthz` 返回 `"version":"1.0.1"`。
- 发布前快照：`../myoj-runtime/stable/backups/1797883527012130228`。`db.dump`、`testsets.tar`、`revision` 的 `SHA256SUMS` 校验全部通过，快照 revision 为上一基线 `ed8c3f1`。
- 数据库 goose 版本保持 `13`，无新增迁移；测试集归档和 admin bootstrap 均幂等完成。
- 通过 Nginx 入口人工验证：admin 登录成功；题库共 8 题，响应包含 `appliedTags` 和 `tagCounts`；`入门 + 数学` 交集与独立计算一致（1 题）。
- 历史记录读取正常。真实 C++20 提交 `445c88ac-b1bc-47a8-8026-0788ebc28030` 返回 **AC，6/6 测试点通过**，随后已出现在提交历史中。

## 4. 回退与已知边界

- `v1.0.0..v1.0.1` 的 `db/migrations` 无差异。确需回退时，先人工确认数据兼容性，再按双环境手册评估 `make stable-rollback VERSION=v1.0.0`；不要直接用旧数据库覆盖新库。
- 旧 API 的前端多标签回退仅支持完整候选集不超过 50 条；本机 Stable 发布采用停服后同标签切换，不经过新 Web + 旧 API 的混合阶段。
- 本机双环境共享 OS 账号，仅限回环受控使用，不等同生产隔离。生产发布仍需单独授权并执行生产编排与安全验收。
- V1.1 ICPC 比赛系统继续暂停。
