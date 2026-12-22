# V1.0.6 本机 Stable 发布执行记录

- 发布标签：`v1.0.6`（带注释标签，消息 `Release v1.0.6`）
- 发布提交：`15dda406b7b01bc239fd0c117bcb426a93dec3d3`
- 上一基线：`v1.0.5` / `16bcc2771ace9bf50da24797f33b722fc2361531`
- 目标：本机 Stable `http://127.0.0.1:3000`；未操作生产环境。
- 执行日期：2026-12-22；部署后健康检查时间 `2026-12-22T09:39:12Z`。

## 发布前

- Dev 与 Stable 工作区均干净；本地带注释标签 `v1.0.6` 指向 `15dda40`，Stable 从干净的 `v1.0.5` 分离检出向前发布。
- `make env-doctor` 的目录权限、Git 元数据、go-judge、Go、pnpm、Node、g++、Nginx、Docker、Compose 和用户 systemd 检查全部 OK。
- 精确候选 `15dda40` 的 `make dev-check` 退出 0：18 项 Python 测试、28 个 Web 测试文件共 109 项、Go vet/test、契约/格式检查和二进制构建通过；最重常规页 `157.7 KiB gzip`，`BUNDLE_BUDGET_OK`。
- `make dev-restart` 后，精确候选执行 `OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify`，进程退出 0。`scripts/local_env.py` 对数据库测试及 `make verify-judge verify-concurrency verify-rejudge test-e2e` 均使用检查返回码的子进程调用，因此整体 0 表示各阶段均成功。
- 验收尾部确认 `REJUDGE_PRIORITY_PASS`：批次 `126/126` 在 `109.9s` 完成；实时样本 `n=12`，延迟最小 `1.42s`、中位 `2.03s`、最大 `3.25s`。Playwright 三浏览器全量回归 `102 passed (6.0m)`，并确认「Dev API 已按原配置恢复并就绪」。
- 相对 `v1.0.5`，候选没有 `db/migrations` 或 `services/judge-worker` 差异。
- 仅对 Dev 执行 `make dev-prune`，退出 0：题目 `15→9`、P1001 提交 `171→99`、总提交 `194→114`、用户 `16→1`、孤立对象文件 `-27`、旧缓存目录 `-6`。裁剪后 Dev 四个服务运行，readyz 为 `{"database":"up","status":"ok"}`，healthz 版本为 `1.0.6`；配置无显式 `SUBMIT_*` 覆盖，运行中的 Dev API 无 `SUBMIT_DAILY_QUOTA` 临时环境变量。

## 发布

执行：

```bash
make stable-deploy VERSION=v1.0.6
```

结果：退出 0。Web 构建与 `BUNDLE_BUDGET_OK` 通过，最重常规页 `157.7 KiB / 250 KiB`；goose 保持版本 13，无迁移执行，测试集归档 `0` 个且 admin bootstrap 幂等跳过，Stable 四个服务启动并通过 HTTP 就绪检查。

发布前快照位于仓库外的 `../myoj-runtime/stable/backups/1797932319336562714`。进入该目录独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部成功；快照 revision 为 `16bcc2771ace9bf50da24797f33b722fc2361531`（`v1.0.5`）。

## Stable 验收

验收使用仓库外临时脚本，通过 Nginx 与 Stable Chromium 执行少量读取、登录/登出及一条真实提交流程；没有运行 Dev 自动化测试套件，没有使用 Dev 凭据，没有豁免 Stable 配额。脚本只在运行时读取 Stable 管理员口令，不输出口令或 Cookie，也不自行创建 Cookie 文件；结果记录后已删除临时脚本和状态文件，浏览器上下文亦已销毁。

| 检查 | 结果 |
|---|---|
| `make env-status` | Stable 记录 `v1.0.6`；judge/worker/api/web 均 running，PostgreSQL/Redis healthy；Dev 仍独立运行 |
| Git 与健康检查 | Stable HEAD 为 `15dda406b7b01bc239fd0c117bcb426a93dec3d3`，工作区干净，exact tag 为 `v1.0.6`；直接 API `:8081` 与 Nginx `:3000` 的 healthz 均返回 `status=ok`、`version=1.0.6` |
| 数据库迁移 | goose 保持版本 `13`，无新增迁移 |
| Nginx 入口登录 | admin 登录 HTTP 200，`/api/v1/me` 返回 `username=admin` 且具有 admin 角色；未记录或输出口令、Cookie |
| 会话清理 | 登出 HTTP 204；原会话随后访问 `/api/v1/me` 返回 401，浏览器上下文已销毁 |
| 题库总数 | 59 题，与发布前基线一致 |
| ECNU 标签与题面 | `tag=ECNU` 共 51 题（50+1）；全部题号以 ECNU 开头，均带 `ECNU` 和恰好一个年份标签；逐一读取当前公开详情，51/51 无「题目来源」 |
| ECNU 年份分布 | 2020=9、2021=7、2022=6、2023=9、2024=8、2025=8、2026=4；列表 `tagCounts` 一致；2026 筛选为 ECNU033/041/046/047 |
| ECNU 抽样详情 | `ecnu-count-valid-character-pairs` 为 `[简单模拟, 2025, ECNU]`；`ecnu-forest-delivery` 为 `[图论, 2026, ECNU]` |
| 提交搜索（提交前） | 全部历史 14 条，admin 筛选 14 条；`ADMIN` 与 `admin` 数量一致且仅返回 admin，未知用户名返回 0 |
| 真实提交 | `d5bb56e8-98d5-4e0f-9afa-e348307384ba` 为 C++20 A+B 公开夹具，HTTP 202 后真实判题为 `FINISHED / AC`，`6/6` 测试点通过，`3ms`、`760KiB`，详情 `username=admin` |
| 提交后历史与搜索 | 全部历史 `14 → 15`，admin 筛选 `14 → 15`；新 ID 同时出现在全部历史及 `ADMIN` 搜索结果中 |
| 提交列表 UI | 共享表头为结果/题目/提交用户/语言/通过/耗时/内存/提交时间/操作，共九列；多行均为九个单元格，各列 x 坐标差不超过 1px；`ADMIN` 搜索及详情页「提交用户 admin」均正常 |
| 题库 UI | ECNU=来源黄色、2026=年份蓝色、图论=算法绿色；ECNU 筛选显示 51 题；无重复「清除标签」芯片，无「第 x / y 页」文字，底部分页导航可见 |
| 编辑器 UI | 「代码模板」「格式化代码」入口可见；旧 Tab/Shift+Tab 提示小字不存在 |
| 备份校验 | 发布前快照 `SHA256SUMS` 全部通过，revision 确为 `v1.0.5` |

验收结论：`STABLE_ACCEPTANCE_PASS`。

## 边界与回退

- `v1.0.5..v1.0.6` 没有 `db/migrations` 或 `services/judge-worker` 差异。回退前仍需人工确认业务数据兼容性，按 `docs/runbooks/local-environments.md` 执行；本次未回退。
- ECNU 清理只改变当前激活题面；不可变历史版本中的旧「题目来源」段落按现有版本设计保留。
- 格式化器没有独立超时，长时间无响应时操作保持等待；浏览器主线程格式化接近 64 KiB 源码可能短暂卡顿，大体积 WASM 首次主动使用时才下载。
- 自定义模板仅保存在当前浏览器、按当前账号隔离，不跨浏览器/设备同步，不上传服务器；清除浏览器数据会同时清除模板。
- 未把 Dev 自动化测试套件或开发凭据指向 Stable；未推送远程，未改写历史，未部署生产环境，V1.1 保持暂停。
