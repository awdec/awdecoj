# Modern OJ — Demo V0.1 实施状态与运行手册

> 更新日期：2026-11-25  
> 上位规格：[`../modern_oj_demo_v0_1_spec.md`](../modern_oj_demo_v0_1_spec.md)  
> 总体路线：[`../modern_oj_roadmap_v1.md`](../modern_oj_roadmap_v1.md)

## 1. 阶段状态

| 阶段 | 内容 | 状态 | 完成条件 |
|---|---|---|---|
| D0 | 工程脚手架、Web/API/Worker 骨架、Compose、CI | **已完成** | 新环境按 README 可启动，Web 能获取 healthz |
| D1 | 设计系统、题库、题目详情、CodeMirror、草稿 | **已完成** | 可浏览、编辑与提交（当时为 Mock） |
| D2 | 迁移、种子数据、真实 API、匿名会话、前端接入 | **已完成** | 前端不再依赖 Mock；提交返回数据库 ID |
| D3 | 独立 Worker、go-judge、C++20 判题、任务恢复 | **已完成（2026-11-25）** | 稳定判定 AC/WA/TLE/MLE/RE/CE 并保留结果 |
| D4 | 限流、正式 Playwright、发布前验证 | 下一步 | 受控环境完整闭环；重启不丢数据、不永久卡死 |

## 2. 当前能力

- 8 道 PostgreSQL 题目、56 个测试点；题库搜索/难度/标签筛选与分页。
- Markdown + KaTeX 题面、公开样例；隐藏测试点只存在于服务端。
- CodeMirror 6 C++20 编辑器、字号、明暗主题、按路由懒加载、本地草稿。
- 匿名 HttpOnly 会话；数据库只存 SHA-256 摘要；提交只能由创建会话读取。
- 独立 Judge Worker 原子认领 PENDING 提交、续租、调用 go-judge、写回真实 verdict。
- 真实判定 AC/WA/TLE/MLE/RE/CE/SE，记录通过测试点数、耗时峰值与内存峰值；CE 展示截断编译日志。
- 页面短轮询状态：排队中 → 判题中 → 已完成；刷新后结果仍在。
- 过期租约自动重试；最多 3 次尝试后标记 SE；`claim_token` 防止旧 Worker 覆盖新结果。

## 3. 数据与 API（D2）

### 3.1 数据库

- `problems`、`test_cases`、`submissions` 与规格 §5 对齐；`problems` 额外有稳定题号 `code`。
- 索引：`submissions(status, lease_until, created_at)`、`submissions(session_token_hash, created_at DESC)`、`test_cases(problem_id, ordinal)`。
- 种子：8 道题 / 56 个测试点（12 公开样例、44 隐藏），含 6 个大数据性能用例。
- 全部 56 个测试点已用独立参考解复核通过；`00003_fix_grid_case.sql` 修正了一处网格样例期望步数。

### 3.2 API

| 方法 | 路由 | 行为 |
|---|---|---|
| `GET` | `/api/v1/problems` | 分页；`q`、`difficulty`、`tag` 筛选；标签与难度统计 |
| `GET` | `/api/v1/problems/:slug` | 题面、标签、限制、公开样例；不含隐藏测试点 |
| `POST` | `/api/v1/submissions` | 校验并写库；返回 `202`、UUID、PENDING 与 Location |
| `GET` | `/api/v1/submissions/:id` | 仅当前匿名会话可读；真实判题状态与结果 |
| `GET` | `/api/v1/healthz` | 进程存活 |
| `GET` | `/api/v1/readyz` | 数据库连通性 |

提交校验：`application/json`、请求体 ≤128 KiB、源码 ≤64 KiB、仅 `cpp20`、题目必须已发布。匿名 Cookie 为
`HttpOnly + SameSite=Lax`，生产环境默认 `Secure`；数据库只存 SHA-256 摘要。

## 4. Judge Worker 与 go-judge（D3）

### 4.1 队列与恢复

- Worker 通过 PostgreSQL CTE + `FOR UPDATE SKIP LOCKED` 原子认领任务，不经过 Redis。
- 认领时写入 `status=JUDGING`、`claim_token`、`lease_until`、`attempt_count + 1`。
- 默认租约 60s；判题期间每 20s 续租。续租失败或认领权被取代时停止写入。
- 结果写回条件：`id + claim_token + status='JUDGING'`；旧 Worker 无法覆盖新结果。
- 租约过期任务可重新认领；达到 3 次尝试后标记 `SE`。
- Worker 崩溃后，任务在租约过期后由新 Worker 接管；不重复计分。
- 单 Worker 单并发；接口预留多 Worker。

### 4.2 编译与执行

- 编译与运行全部在 go-judge 沙箱内完成；API 与 Worker 都不直接 `exec` 用户源码。
- 编译命令固定：`/usr/bin/g++ -std=c++20 -O2 -pipe -o a a.cc`。
- 编译限制：CPU 10s、墙钟 20s、内存 512 MiB、进程数 64、输出收集 64 KiB；日志截断至 16 KiB。
- 执行限制：CPU = 题目时间限制、墙钟 = 2×CPU + 1s、内存 = 题目限制、进程数 64、stdout 收集 16 MiB。
- 编译产物通过 go-judge 缓存 fileId 复用；任务结束删除缓存文件。
- 每个测试点以 stdin 传入，收集 stdout；按**空白分词**比较，忽略多余空白。
- verdict 映射：
  - 全部通过 → AC
  - 输出不一致 → WA
  - Time Limit Exceeded → TLE
  - Memory Limit Exceeded → MLE
  - NonzeroExitStatus / Signalled / DangerousSyscall → RE
  - OutputLimitExceeded → WA（V0.1 不单独提供 OLE verdict）
  - 编译失败 → CE
  - 重试耗尽或系统错误 → SE
- 时间/内存取已执行测试点的峰值；CE 的耗时/内存为空。

### 4.3 本地 go-judge

- 版本：**v1.14.1**，本地原生运行；只监听 `127.0.0.1:5050`。
- 仓库 `infra/judge/mount.yaml` 提供只读 `/usr`、`/lib` 等挂载与 tmpfs `/w`、`/tmp`；本地宿主使用 g++ 11.4。
- `make judge` 启动；`make dev` 自动启动 go-judge 与 Worker。未安装时跳过 Worker 并提示。
- **仅限本地/受控开发**：生产必须使用独立 Judge 主机/VM、最小权限、网络隔离与安全评审，不得照搬 `--privileged` 公开部署。

### 4.4 诊断夹具

`tests/judge-fixtures/` 提供 6 个真实提交：

| 文件 | verdict |
|---|---|
| `ac.cpp` | AC |
| `wa.cpp` | WA |
| `ce.cpp` | CE |
| `tle.cpp` | TLE |
| `mle.cpp` | MLE |
| `re.cpp` | RE |

完整 dev 环境运行：

```bash
make verify-judge
```

## 5. 本地启动

```bash
make setup
make dev
```

`make dev` 依次启动 PostgreSQL、执行 goose 迁移、启动 go-judge、Judge Worker、API 与 Vite。

| 页面/服务 | 地址 |
|---|---|
| 题库 | <http://127.0.0.1:5173/problems> |
| 题目示例 | <http://127.0.0.1:5173/problems/a-plus-b> |
| API | <http://127.0.0.1:8080> |
| go-judge（仅本机） | `127.0.0.1:5050` |
| PostgreSQL | `127.0.0.1:5432` |

常用命令：

```bash
make judge          # 仅启动本地 go-judge
make worker         # 仅启动 Judge Worker
make verify-judge   # 提交 6 个诊断夹具并断言 verdict
make migrate        # 应用迁移与种子
make migrate-status # 查看迁移状态
```

## 6. 验收记录

### 6.1 D3 判题

| 检查项 | 结果 |
|---|---|
| go-judge v1.14.1 启动并编译 C++20 | PASS |
| `make verify-judge`：AC/WA/CE/TLE/MLE/RE | **6/6 PASS** |
| AC 结果 | PASS：P1001 6/6，3 ms / 0.8 MiB |
| CE 结果 | PASS：编译错误写入 `compile_log`，页面展示错误行 |
| TLE 结果 | PASS：无限循环判定 TLE，约 1102 ms |
| MLE 结果 | PASS：300 MiB 写入触发 MLE，约 262160 KB |
| RE 结果 | PASS：空指针写入判定 RE |
| 大数据 AC | PASS：P1007（200k LIS）7/7 11 ms；P1005（200k 区间和）6/6 26 ms |
| 过期租约恢复 | PASS：手工置为过期 JUDGING、attempt=1，Worker 重新认领后 attempt=2，AC |
| 重试耗尽 | PASS：attempt=3 且租约过期标记 SE |
| claim_token 保护 | 查询条件包含 `claim_token`，旧 Worker 无法覆盖 |
| 隐藏测试点 | PASS：公开 API 仅返回 12 个样例，隐藏数据不出库 |
| 会话隔离 | PASS：其他匿名会话读取提交返回 404 |
| Web 端真实判题 | PASS：提交后自动 PENDING → JUDGING → AC，展示 6/6、耗时、内存 |
| Web 端 CE | PASS：展示截断后的编译错误 |
| 移动端 | PASS：题面/代码 Tab、编辑器与提交可用 |
| 题库页依赖 | PASS：不加载 CodeMirror / KaTeX |
| 浏览器 console error / pageerror | 0 |
| `make check` | PASS（Web 27 个单测 + Go 单元测试 + 构建） |
| 种子数据 | PASS：56/56 参考解复核 |
| 一条命令启动 | PASS：`make dev` 启动数据库、迁移、go-judge、Worker、API、Web |

### 6.2 包体积

| 产物 | 大小（gzip） | 加载时机 |
|---|---|---|
| 首屏共享 JS | 约 **198 KiB** | 题库页 |
| 首屏 CSS | 约 **8 KiB** | 题库页 |
| 题目页 chunk | 约 **150 KiB** | 进入题目页 |
| CodeMirror chunk | 约 **169 KiB** | 编辑器挂载时 |
| KaTeX 字体 | 按公式实际使用 | 题面出现公式时 |

## 7. 依赖

- Go：chi、pgx v5、sqlc、goose、google/uuid。
- Web：React 19、TanStack Router/Query、Tailwind 4、Radix、CodeMirror 6、react-markdown/remark/rehype、KaTeX、Motion。
- 判题：criyle/go-judge v1.14.1、宿主 g++ 11.4（C++20）。
- 许可证均为 MIT / Apache-2.0 / ISC；完整传递依赖审查在 D4 前复核。

## 8. 当前明确缺口

- 限流与配额尚未实现（D4）。
- 正式 Playwright 测试套件与 CI E2E 未入库（D4）。
- 判题状态仍用短轮询，未接入 SSE（V0.1 规格明确用轮询）。
- 无自定义 SPJ、交互题、多语言（V0.1 不做）。
- 本地 go-judge 复用宿主只读 `/usr` 与 cgroup；生产隔离、独立 Judge 主机、监控/告警/备份未完成。
- 匿名会话清除 Cookie 后无法恢复旧提交。

## 9. 安全边界

- API 永不执行用户代码；Worker 只通过内网 HTTP 调用 go-judge。
- 隐藏测试点只存在于数据库/Worker 内存，绝不下发浏览器。
- go-judge 只监听回环地址；本地配置不等于生产安全配置。
- 编译输出与用户输出在页面中转义展示，日志有长度上限。
- 所有 verdict 来自真实沙箱执行；不存在 Mock verdict。
- Demo 默认仅限本地/受控环境，正式公开前必须完成独立隔离与安全审计。

## 10. 下一步（D4）

1. 实现请求限流与提交配额（IP + session 双维度），补 429 响应与前端提示。
2. 将本地 Playwright 脚本正式入库，覆盖题库、编辑、提交、轮询、结果、会话隔离与移动端。
3. 用 Docker Compose 验证 API/Worker/PostgreSQL/go-judge 的启动顺序与重启恢复。
4. 增加结构化判题日志、指标与队列积压观测；验证 10 个并发提交不丢单。
5. 完成生产模拟部署：go-judge 仅内网、Nginx HTTPS、备份与回滚演练。
6. 复核依赖、安全与性能预算，形成 V0.1 发布前验收报告。
