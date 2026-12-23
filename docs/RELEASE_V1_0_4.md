# Modern OJ — V1.0.4 发布验收记录

> 版本基线：`1.0.4`（Git Tag：`v1.0.4`）
>
> 发布提交：`ffdec55cee97a55ccf352b914f9b3b17937d01fa`
>
> 上一基线：`v1.0.3` / `75bb54f827c1c5896d2dcabf2bca8438aedc4ddd`
>
> 发布范围：仅本机 Stable（`http://127.0.0.1:3000`），未部署生产环境
>
> 详细执行记录：[`archive/report/2026-12-22/v1_0_4_stable_verification.md`](../archive/report/2026-12-22/v1_0_4_stable_verification.md)

## 1. 本版交付

- 做题页桌面端工作区占满页头以下区域，整页不再滚动；左侧题面卡片独立滚动，右侧编辑器从工作区顶部起固定。
- 标题和时空限制各只渲染一次，位于首行左右两列；时空限制与分隔条同顶，编辑器位于其下方的同一右栏并共同到底部。分隔条调整只改变宽度，不改变固定垂直几何。
- 极矮视口下仅编辑器区域内部滚动，时空限制保持固定且提交按钮仍可触达；移动端继续使用原有题面/代码 Tab 和普通文档流。
- 采用单实例响应式网格，避免重复渲染标题、难度与标签。新增及更新的 `p0-sticky-editor.spec.ts` 覆盖固定坐标、左栏滚动、分栏键盘调整、420px 兜底和移动端回归。
- Go、Web、OpenAPI 及 API/Worker Dockerfile 版本均对齐 `1.0.4`。相对 `v1.0.3` 没有数据库 migration，也没有 Judge Worker 判题或沙箱逻辑变更。

## 2. Dev 验证

- 精确发布候选 `ffdec55` 的 `make dev-check` 退出 0：17 项本机环境测试、23 个 Web 测试文件共 79 项、Go vet/test、契约与格式检查、全部二进制构建通过；`BUNDLE_BUDGET_OK`，最重常规页 `157.8 KiB gzip`（预算 `250 KiB`）。
- 精确候选的 `p0-sticky-editor.spec.ts` 在 Chromium/Firefox/WebKit 共 **12/12 通过（29.2s）**。
- 功能提交 `875ec7c` 的完整三浏览器回归为 **63/63 通过（4.1m）**；最大 LCP `1290ms`、INP `88ms`、CLS `0.0037`，均在门禁内。`ffdec55` 相对该功能提交仅对齐版本元数据，已在精确候选上重跑上述检查与专项 E2E。
- 后端回归另行通过 `ALL_VERDICTS_PASS`、10/10 并发 AC 和 `490/490` 重判（687.5s；73 条实时提交全部 AC，最大延迟 `7.70s`，预算 `9.87s`）。最终单实例网格调整后已重跑全部 63 项浏览器用例。
- Dev 临时每日配额豁免仅用于测试，结束日志均确认「Dev API 已按原配置恢复并就绪」；Stable 配额从未修改。

## 3. Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.0.4`，退出 0；Web、API、Worker、go-judge 均运行，`/api/v1/healthz` 返回 `"version":"1.0.4"`。
- 发布前快照：`../myoj-runtime/stable/backups/1797910283849854464`。独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部通过；快照 revision 为上一基线 `75bb54f827c1c5896d2dcabf2bca8438aedc4ddd`。
- 数据库 goose 保持版本 `13`，无新增迁移；测试集归档和 admin bootstrap 均幂等完成。
- 通过 Nginx 入口验证 admin 登录成功；题库总计 59 题，历史记录读取正常。
- 真实 C++20 提交 `a6eda277-3a46-4a6e-a4cc-ad32ccd79cba` 返回 **FINISHED / AC，6/6 测试点通过**（3ms、604KiB），随后已出现在提交历史中（历史总数 2 → 3）。未豁免 Stable 配额。
- 临时 Playwright 验收脚本在三浏览器均通过：1280×600 下整页滚动范围为 0，左栏滚动时 limits/divider/editor 坐标不变；420px 下仅编辑器滚动且 limits 固定；分栏调整不改变垂直几何；移动端 Tab 布局正常。脚本已删除。

## 4. 回退与已知边界

- `v1.0.3..v1.0.4` 的 `db/migrations` 与 `services/judge-worker` 均无差异。确需回退时，仍先人工确认业务数据兼容性，再按双环境手册评估 `make stable-rollback VERSION=v1.0.3`；不要直接用旧数据库覆盖新库。
- 本机双环境共享 OS 账号，仅限回环受控使用，不等同生产隔离。生产发布仍需单独授权并执行生产编排与安全验收。
- 未推送远程，未改写历史，未部署生产环境；V1.1 ICPC 比赛系统继续暂停。
