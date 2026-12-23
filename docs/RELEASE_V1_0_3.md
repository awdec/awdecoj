# Modern OJ — V1.0.3 发布验收记录

> 版本基线：`1.0.3`（Git Tag：`v1.0.3`）  
> 发布提交：`75bb54f827c1c5896d2dcabf2bca8438aedc4ddd`  
> 上一基线：`v1.0.2` / `97c6f4613e03fb38d8378c7360843eb0c70fdbf7`  
> 发布范围：仅本机 Stable（`http://127.0.0.1:3000`），未部署生产环境  
> 详细执行记录：[`archive/report/2026-12-22/v1_0_3_stable_verification.md`](../archive/report/2026-12-22/v1_0_3_stable_verification.md)

## 1. 本版交付

- 做题页桌面端右侧编辑器列吸附在页头下方（`lg:sticky lg:top-20`），左侧题面随页面正常滚动；移动端题面/代码 Tab 行为不变。
- 矮视口下代码区高度自适应收缩，保证编辑器吸附时底部「提交代码」按钮仍完整可见；页面提示文案同步说明滚动行为。
- 新增 `p0-sticky-editor.spec.ts`，覆盖桌面吸附、题面滚动、矮视口按钮可见性和移动端普通文档流。
- Go、Web、OpenAPI 及 API/Worker Dockerfile 版本均对齐 `1.0.3`。相对 `v1.0.2` 没有数据库 migration，也没有 Judge Worker 判题或沙箱逻辑变更；已部署的 `v1.0.2` 私有题面图片链路未改动。

## 2. Dev 验证

- `make dev-check` 退出 0：17 项本机环境测试、23 个 Web 测试文件共 79 项、Go vet/test、契约与格式检查、全部二进制构建通过；`BUNDLE_BUDGET_OK`，最重常规页 `157.8 KiB gzip`（预算 `250 KiB`）。
- 完整 `make dev-verify` 退出 0：PostgreSQL/store 与备份测试通过；真实判题 `ALL_VERDICTS_PASS`；10 路并发 `CONCURRENCY_PASS`（10/10 AC）。
- 重判 `386/386` 完成，耗时 `549.5s`；59 条实时提交全部 AC，延迟最小 `1.22s`、中位数 `2.43s`、最大 `7.70s`，预算 `9.27s`，`REJUDGE_PRIORITY_PASS`。
- Chromium/Firefox/WebKit 共 `57 passed (3.8m)`。三浏览器合计最大 LCP `840ms`、INP `88ms`、CLS `0.0037`，均在门禁内。
- 首次完整 E2E 因 Dev Admin 每日提交配额耗尽而失败。经用户明确授权，仅本轮 Dev API 临时设置 `SUBMIT_DAILY_QUOTA=0`，保留频率和并发限制；验证结束已输出「Dev API 已按原配置恢复并就绪」。Stable 配额从未修改。

## 3. Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.0.3`，退出 0；Web、API、Worker、go-judge 均运行，`/api/v1/healthz` 返回 `"version":"1.0.3"`。
- 发布前快照：`../myoj-runtime/stable/backups/1797907167178223274`。`db.dump`、`testsets.tar`、`revision` 的 `SHA256SUMS` 校验全部通过，快照 revision 为上一基线 `97c6f46`。
- 数据库 goose 保持版本 `13`，无新增迁移；测试集归档和 admin bootstrap 均幂等完成。
- 通过 Nginx 入口验证 admin 登录成功；题库总计 59 题，历史记录读取正常。
- 真实 C++20 提交 `bee15374-2f90-4a2d-a55f-89b8c8225ddb` 返回 **FINISHED / AC，6/6 测试点通过**（3ms、584KiB），随后已出现在提交历史中（历史总数 1 → 2）。
- 在 `array-sum` 页以 1280×600 视口实测：编辑器列 computed position 为 `sticky`，题面列为 `static`；滚动至 175px 和 355px 时编辑器均位于 `y=80`，题面从 `y=40` 移至 `y=-140`；提交按钮底边 `570.5px`，完整位于 600px 视口内。

## 4. 回退与已知边界

- `v1.0.2..v1.0.3` 的 `db/migrations` 与 `services/judge-worker` 均无差异。确需回退时，仍先人工确认业务数据兼容性，再按双环境手册评估 `make stable-rollback VERSION=v1.0.2`；不要直接用旧数据库覆盖新库。
- 极矮视口（约低于 590px 高）下编辑器卡片可能轻微超出视口，属于已知边界。
- 本机双环境共享 OS 账号，仅限回环受控使用，不等同生产隔离。生产发布仍需单独授权并执行生产编排与安全验收。
- V1.1 ICPC 比赛系统继续暂停。
