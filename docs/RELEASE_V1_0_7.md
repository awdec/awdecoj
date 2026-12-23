# Modern OJ — V1.0.7 发布验收记录（V1.1 前收官版）

> 版本基线：`1.0.7`（Git Tag：`v1.0.7`）
>
> 发布提交：`fa7670813905e273df71326a415de5c40bb57232`
>
> 上一基线：`v1.0.6` / `15dda406b7b01bc239fd0c117bcb426a93dec3d3`（同版本修复同步提交 `c0201f07e6f3fab2b415e20e327bfb877a11eade`）
>
> 发布范围：仅本机 Stable（`http://127.0.0.1:3000`），未部署腾讯云轻量生产环境
>
> 详细执行记录：[`report/2026-12-23/v1_0_7_stable_verification.md`](../report/2026-12-23/v1_0_7_stable_verification.md)

## 1. 本版交付

- 延续并正式纳入自 `v1.0.6` 以来的全部开发提交：
  - 统一 Modern M 品牌图标与 favicons（`aaa397a`）。
  - 新增腾讯云轻量双机部署与运维工具（`427a4f4`）。
  - 统一做题页编辑器视觉与高频交互修复（`dd487b7`、`5c01b10`、`e35ff1e`）：补全提示词替换、模板与保存队列竞态修复、移动端懒加载与吸底操作区等。
- 编辑器格式化性能优化与光标保持（`a06c4e7`）：
  - `infra/Dockerfile.web` 构建后对 `dist/assets` 下大于 1 KiB 的 `*.js` / `*.css` / `*.wasm` / `*.svg` 进行 `gzip -9 -n` 预压缩；`infra/nginx/modern-oj.conf` 仅在 `location /assets/` 内启用 `gzip_static on;` 与 `gzip_vary on;`（避免全局动态 `gzip on;`）。
  - 新增 `preloadFormatter`，在做题页编辑器聚焦、悬停/聚焦「格式化代码」按钮以及已预热后切换语言时提前加载 WASM 格式化器（只读/出题后台未绑定保存回调时不预热）。
  - 使用最小差异补丁（`formatChange`）与锚点映射（`mapFormattedOffset`），`Ctrl/⌘+S` 或按钮格式化后保持光标位置/多选区，并标记 `isolateHistory.of("full")` 支持单步撤销。
- 题库筛选摘要新增当前筛选结果已通过题数（`fa76708`）：
  - OpenAPI `ProblemListResponse` 新增必填字段 `solvedCount`，并同步生成 `apps/web/src/lib/api-contract.gen.ts`。
  - `db/queries/problems.sql` 的 `CountProblems` 复用同一组筛选条件，一次聚合查询同时返回 `total` 与 `solved_count`（不增加数据库往返）；复用用户/会话进度，与每行 `userStatus` 口径一致。
  - 前端题库页筛选摘要展示为 `共 N 道题 · 已通过 M 道题`（有筛选条件时后接 `· K 个筛选条件`）；兼容旧 API 多标签回退路径与未返回 `solvedCount` 的场景。
- Go、Web、OpenAPI 及 API/Worker Dockerfile 版本均对齐 `1.0.7`。相对 `v1.0.6` 没有数据库 migration，也没有 `services/judge-worker` 判题或沙箱逻辑变更。

## 2. Dev 验证

- `make dev-check` 退出 0：20 项 Python 测试、31 个 Web 测试文件共 140 项、Go `vet` / `test` / `build`、OpenAPI 契约与格式检查均通过；`BUNDLE_BUDGET_OK`，最重常规页 `158.1 KiB gzip`（预算 `250 KiB`）。
- 真实 PostgreSQL 集成测试 `TestPostgresListProblemsTagIntersection`（隔离 schema）通过（`0.79s`）：覆盖未筛选、多标签交集、分页不改变 `solvedCount`、归档已通过题目排除、无匹配/未通过为 0。
- Playwright 三浏览器定向回归：
  - `editor-enhancements.spec.ts`：**39/39 通过（2.1m）**（含格式化后光标保持断言）。
  - `d4-journey.spec.ts`：**12/12 通过（1.3m）**（含筛选摘要 `已通过 \d+ 道题` 断言）。
- 按本轮确认范围，仅执行代码检查与目标回归测试，未执行全量 `make dev-verify` / `verify-rejudge` 或修改 Stable 数据。

## 3. Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.0.7`，退出 0；Web、API、Worker、`go-judge` 均运行，直接 API（`:8081`）与 Nginx 入口（`:3000`）的 `/api/v1/healthz` 均返回 `"version":"1.0.7"`，`/api/v1/readyz` 返回 `{"database":"up","status":"ok"}`。
- `../myoj-stable` 为干净的分离 HEAD，精确指向 `fa7670813905e273df71326a415de5c40bb57232`（`v1.0.7`）。
- 发布前快照：`../myoj-runtime/stable/backups/1798021160565893042`。独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部通过；快照 revision 为 `c0201f07e6f3fab2b415e20e327bfb877a11eade`。
- 数据库 goose 保持版本 `13`，无新增迁移；测试集归档和 admin bootstrap 均幂等完成。
- 通过 Nginx 入口验证 admin 登录 HTTP 200；验收后登出 HTTP 204，确认原会话再次访问 `/api/v1/me` 返回 401。未记录或输出口令、Cookie。
- API 全页扫描核对 `solvedCount`：全量 `59` 题中已通过 `9` 题（`solvedCount=9`），筛选 `ECNU` 后 `51` 题中已通过 `8` 题（`solvedCount=8`），均与逐条 `userStatus == "SOLVED"` 统计完全一致。
- Stable Chromium 实测题库筛选摘要：未筛选显示「`共 59 道题 · 已通过 9 道题`」，筛选 `ECNU` 后显示「`共 51 道题 · 已通过 8 道题 · 1 个筛选条件`」。

## 4. 回退与后续说明

- `v1.0.6..v1.0.7` 的 `db/migrations` 与 `services/judge-worker` 均无差异。确需回退时，先核对业务数据兼容性，再按双环境手册评估 `make stable-rollback VERSION=v1.0.6`。
- 腾讯云轻量生产镜像尚未基于 `v1.0.7` 重建与发布；后续上线生产时需重建 `infra/Dockerfile.web`（启用 `.gz` 预压缩）并在目标 `nginx:1.27-alpine` 容器内验证 `.wasm` 返回 `Content-Type: application/wasm` 与 `Content-Encoding: gzip`。
- 本机双环境共享 OS 账号，仅限回环受控使用；未推送远程，未改写历史。**`v1.0.7` 为 V1.1 前的最后一个收官版本，V1.1 暂停。**
