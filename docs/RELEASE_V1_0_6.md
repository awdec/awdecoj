# Modern OJ — V1.0.6 发布验收记录

> 版本基线：`1.0.6`（Git Tag：`v1.0.6`）
>
> 发布提交：`15dda406b7b01bc239fd0c117bcb426a93dec3d3`
>
> 上一基线：`v1.0.5` / `16bcc2771ace9bf50da24797f33b722fc2361531`
>
> 发布范围：仅本机 Stable（`http://127.0.0.1:3000`），未部署生产环境
>
> 详细执行记录：[`archive/report/2026-12-22/v1_0_6_stable_verification.md`](../archive/report/2026-12-22/v1_0_6_stable_verification.md)

## 1. 本版交付

- 标签分为**来源、年份、算法**三类，未选中筛选芯片及题目标签分别采用黄色、蓝色、绿色；`ECNU` 归为来源，四位数字归为年份，其余标签归为算法，并保留文字分类提示，不只依赖颜色区分。
- 延续并验收入库的 ECNU 数据清理：51 道题的当前激活题面均已移除「题目来源」，全部保留 `ECNU` 及对应年份标签。不可变历史版本按既有设计不变。
- 题库页移除重复的已选标签清除芯片及「第 x / y 页」文字，保留底部页码导航；做题页移除「Tab 缩进 · Shift+Tab 反缩进 · Esc 后按 Tab 移出焦点」提示小字，键盘行为不变。
- 编辑器增加 C++20 / Python 3 竞赛常用补全与算法片段、工具栏及 `Ctrl/⌘+S` 格式化并保存草稿、自定义模板的新增/编辑/删除/插入。C++ 使用 clang-format WASM，Python 使用 Ruff WASM，均按需懒加载，不触发提交或样例运行。
- 提交记录改为共享的九列表格，跨记录按列对齐；新增「提交用户」列及详情页标识，支持按用户名精确搜索（去除首尾空格、忽略大小写，最长 24 字符），始终叠加既有 `mine` / `all` 可见范围，不改变权限。当前与 legacy 提交映射、OpenAPI 及生成类型同步更新。
- 修复 `make dev-prune` 遗漏 `test_case_manifests` 输入/输出对象键而误删 cases 的问题，并将 `s1` 开头的 E2E 测试用户纳入清理规则；仅影响 Dev 运维，不改变 Stable 数据。
- Go、Web、OpenAPI 及 API/Worker Dockerfile 版本均对齐 `1.0.6`。相对 `v1.0.5` 没有数据库 migration，也没有 Judge Worker 判题或沙箱逻辑变更。

## 2. Dev 验证

- 精确发布候选 `15dda40` 的 `make env-doctor` 全部 OK，`make dev-check` 退出 0：18 项 Python 测试、28 个 Web 测试文件共 109 项、Go vet/test、契约与格式检查、全部二进制构建通过；`BUNDLE_BUDGET_OK`，最重常规页 `157.7 KiB gzip`（预算 `250 KiB`）。
- 精确候选执行 `OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify`，整体退出 0，PostgreSQL 集成检查、`verify-judge`、`verify-concurrency`、`verify-rejudge` 和三浏览器 E2E 均成功：
  - 重判批次完成 `126/126`，耗时 `109.9s`；期间实时提交 `n=12`，延迟最小 `1.42s`、中位 `2.03s`、最大 `3.25s`，`REJUDGE_PRIORITY_PASS`。
  - Playwright 三浏览器全量回归 **102/102 通过（6.0m）**。
- Dev 临时每日配额豁免仅用于本轮测试，结束日志确认「Dev API 已按原配置恢复并就绪」；后续检查确认运行中的 Dev API 没有 `SUBMIT_DAILY_QUOTA` 覆盖，Stable 配额从未修改。
- 仅对 Dev 执行 `make dev-prune`，退出 0：题目 `15→9`、P1001 提交 `171→99`、总提交 `194→114`、用户 `16→1`，清理 27 个孤立对象文件及 6 个旧缓存目录；裁剪后 Dev 全部服务运行、readiness 与 `1.0.6` 健康检查正常。

## 3. Stable 发布与验收

- 执行 `make stable-deploy VERSION=v1.0.6`，退出 0；Web、API、Worker、go-judge 均运行，直接 API 与 Nginx 入口的 `/api/v1/healthz` 均返回 `"version":"1.0.6"`。Stable 为干净的分离 HEAD，精确指向 `v1.0.6`。
- 发布前快照：`../myoj-runtime/stable/backups/1797932319336562714`。独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部通过；快照 revision 为上一基线 `16bcc2771ace9bf50da24797f33b722fc2361531`。
- 数据库 goose 保持版本 `13`，无新增迁移；测试集归档和 admin bootstrap 均幂等完成。
- 通过 Nginx 入口验证 admin 登录 HTTP 200；验收后登出 HTTP 204，并确认原会话再次访问 `/api/v1/me` 返回 401。未记录或输出口令、Cookie。
- 题库总计 59 题。ECNU 筛选为 51 题（分页 50+1），逐一读取 51 个当前公开题面，**51/51** 无「题目来源」且带 `ECNU` 和年份标签；年份分布为 2020=9、2021=7、2022=6、2023=9、2024=8、2025=8、2026=4，`tagCounts` 一致。
- Stable Chromium 实测提交表为九列，所有行均为九个单元格且列坐标对齐；`ADMIN` 搜索返回 `admin` 记录，新提交出现在全部历史及用户名筛选结果中，详情页显示「提交用户 admin」。
- 真实 C++20 A+B 提交 `d5bb56e8-98d5-4e0f-9afa-e348307384ba` 返回 **FINISHED / AC，6/6 测试点通过**（`3ms`、`760KiB`），提交历史总数 `14 → 15`。未豁免 Stable 配额，也未运行 Dev E2E 套件。
- Stable 前端实测确认来源/年份/算法三类配色、ECNU 筛选 51 题、无重复已选标签芯片及页码文字、底部导航存在；编辑器「代码模板」「格式化代码」入口可见，旧提示小字已移除。

## 4. 回退与已知边界

- `v1.0.5..v1.0.6` 的 `db/migrations` 与 `services/judge-worker` 均无差异。确需回退时，先人工确认业务数据兼容性，再按双环境手册评估 `make stable-rollback VERSION=v1.0.5`；不要直接用旧数据库覆盖新库。
- 格式化器没有独立超时，WASM 加载或格式化长时间无响应时相关操作会保持等待；格式化在浏览器主线程执行，接近 64 KiB 的源码可能造成短暂卡顿。大体积 WASM 仅在首次主动格式化时下载。
- 自定义模板仅属于当前浏览器和当前账号，不跨浏览器/设备同步，不上传服务器；清除浏览器数据会同时清除模板。仅支持现有 C++20 / Python 3 编辑器，不自动格式化提交历史中的旧代码。
- 本机双环境共享 OS 账号，仅限回环受控使用，不等同生产隔离。生产发布仍需单独授权并执行生产编排与安全验收。
- 未推送远程，未改写历史，未部署生产环境；V1.1 ICPC 比赛系统继续暂停。
