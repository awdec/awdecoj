# Modern OJ — Demo V0.1 实施状态与运行手册

> 更新日期：2026-11-25  
> 上位规格：[`../modern_oj_demo_v0_1_spec.md`](../modern_oj_demo_v0_1_spec.md)  
> 总体路线：[`../modern_oj_roadmap_v1.md`](../modern_oj_roadmap_v1.md)

## 1. 阶段状态

| 阶段 | 内容 | 状态 | 完成条件 |
|---|---|---|---|
| D0 | 工程脚手架、Web/API/Worker 骨架、Compose、CI | **已完成（2026-11-25）** | 新环境按 README 可启动，Web 能获取 healthz |
| D1 | 设计系统、题库、题目详情、CodeMirror、草稿、Mock 提交 | **已完成（2026-11-25）** | 可浏览题目、编辑与提交（提交为 Mock） |
| D2 | 迁移、种子数据、真实 API、匿名会话 | 下一步 | 前端不再依赖 Mock；提交返回数据库 ID |
| D3 | go-judge、C++20 编译、测试点判定、任务恢复 | 未开始 | 稳定判定 AC/WA/CE/TLE/RE 并保留结果 |
| D4 | 轮询、结果页、限流、E2E、Compose 验证 | 未开始 | 受控环境完整闭环；重启不丢数据、不永久卡死 |

## 2. D0 交付物

- **Monorepo 骨架**：`apps/web`、`apps/api`、`services/judge-worker`、`db/`、`infra/`、`tests/`。
- **Web**：React 19 + TypeScript strict + Vite 8；TanStack 文件路由与 Query；Tailwind 4 设计 Token；暗色优先主题切换；API 健康状态徽标。
- **API**：Go + chi；`GET /api/v1/healthz`；结构化 JSON 日志、请求 ID、恢复、超时、安全响应头、JSON 404/405、优雅退出；handler 单元测试。
- **Worker**：独立进程骨架与配置加载；明确标记判题链路未实现，不伪造任何结果。
- **本地依赖**：`infra/compose.yaml` 启动 PostgreSQL 18（仅绑定 `127.0.0.1`，带健康检查）。
- **开发体验**：`make setup`、`make dev`、`make check`、`make build`；`scripts/dev.sh` 一条命令启动数据库、API 与 Web。
- **CI**：Web lint/format/typecheck/test/build；Go vet/test/build；Compose 配置校验。

## 3. D1 交付物

### 3.1 题库与题面

- 8 道 Mock 题目（P1001–P1008），覆盖入门、数组、字符串、前缀和、排序、DP、BFS 等标签。
- 关键词搜索（题号、标题、slug、标签）、难度筛选、标签筛选、每页 6 条分页；空态可一键清除筛选。
- 题目详情渲染 Markdown、GFM 表格与 KaTeX 公式；公开样例支持一键复制；显示时间/内存限制与标签。
- 桌面固定双栏；窄屏「题面与样例 / 代码与提交」Tab。移动端在题面 Tab 下不挂载编辑器。

### 3.2 编辑器与草稿

- CodeMirror 6 **按路由懒加载**，独立 chunk；题库页不会请求编辑器代码。
- C++20 语法高亮、行号、括号匹配、搜索、快捷键；浅/深主题跟随应用主题。
- 字号 12–20px，偏好写入 `localStorage`；编辑器内容按 `problemId + cpp20` 自动保存，350ms 防抖并在卸载时补写。
- 刷新页面恢复草稿；「重置代码」使用确认 Dialog，恢复初始模板并清除草稿。
- 源码大小限制 64 KiB，超限时前端禁用提交并提示。

### 3.3 Mock 提交与结果

- 提交后立即出现 PENDING（排队中），约 0.9s 后 JUDGING（判题中），约 2.4s 后 FINISHED / AC。
- 结果面板展示 verdict、通过测试点 12/12、耗时、内存与三阶段时间线；可进入 `/submissions/:id` 查看源码与结果。
- 记录保存在当前浏览器 `localStorage`，刷新后仍可读取；不同浏览器互不可见。
- **明确边界**：D1 的提交结果完全由本地计时器模拟，**不会编译或运行代码**；界面持续显示「Mock 结果」，D3 接入真实判题，D4 前必须移除 Mock 路径。
- 题库与题面来自 `src/features/problems/mock-problems.ts`，不包含隐藏测试点。

### 3.4 视觉与可访问性

- 统一设计 Token、暗色优先、单一青蓝高亮色；Button/Input/Badge/Card/Tabs/Dialog/Tooltip/Skeleton/Pagination 基础组件。
- Motion 用于题库列表入场与结果面板出现；尊重 `prefers-reduced-motion`。
- 键盘焦点可见、跳过导航链接、语义化标题、Tooltip/Dialog 基于 Radix 原语。
- 题库页不加载 CodeMirror 与 KaTeX；编辑器仅在需要时加载。

## 4. 本地启动

```bash
make setup
make dev
```

| 页面 | 地址 |
|---|---|
| 题库 | <http://127.0.0.1:5173/problems> |
| 题目示例 | <http://127.0.0.1:5173/problems/a-plus-b> |
| 提交示例 | 提交后点击结果面板的「查看提交详情」 |
| API | <http://127.0.0.1:8080/api/v1/healthz> |
| PostgreSQL | `127.0.0.1:5432` |

停止：`Ctrl-C` 结束 API/Web；`make dev-down` 停止数据库容器。

## 5. 验收记录

### 5.1 D0

| 检查项 | 结果 |
|---|---|
| Go 格式 / vet / test / build | PASS |
| Web frozen install / lint / format / typecheck / test / build | PASS |
| `make check` | PASS |
| Compose 配置、PostgreSQL 健康、API 直连、Vite 代理、SPA 入口 | PASS |
| Chromium headless 渲染 `/problems` 并显示「API 正常」 | PASS |
| `make dev` + SIGINT：API 优雅退出、无残留 Vite/Go 进程 | PASS |

### 5.2 D1

| 检查项 | 结果 |
|---|---|
| `make check` | PASS（Web 37 个单测 + Go 单测 + 生产构建） |
| 题库首屏 8 题、每页 6 条、第二页 2 条 | PASS |
| 搜索「前缀和」→ P1005 | PASS |
| 难度「困难」→ 2 题；叠加标签「BFS」→ P1008 | PASS |
| 题面 KaTeX 实际渲染（8 道题均无 `.katex-error`） | PASS |
| CodeMirror 实际加载并显示 C++ 源码 | PASS |
| 字号 14→16 并持久化，删除/重载后保持 | PASS |
| 草稿输入后在 350ms 内写入 `modern-oj:draft:1:cpp20` | PASS |
| 刷新页面后草稿仍存在 | PASS |
| 重置 Dialog：取消保留草稿；确认恢复模板并清除旧草稿 | PASS |
| 提交后 PENDING → JUDGING → FINISHED / AC，12/12 通过 | PASS |
| `/submissions/:id` 展示 AC、耗时/内存与提交源码 | PASS |
| 明暗主题切换后页面与编辑器颜色同步 | PASS |
| 移动端 390px：题面 Tab 不挂载编辑器；切到代码 Tab 后正常编辑与提交 | PASS |
| 题库页资源列表不含 CodeMirror / KaTeX | PASS |
| 浏览器 console error / pageerror | 0 |

D1 交互验收使用本机 `playwright-core` + 系统 Chromium 的临时脚本完成；正式 Playwright 测试套件按路线图在 D4 入库并接入 CI。

### 5.3 包体积

| 产物 | 大小（gzip） | 加载时机 |
|---|---|---|
| 首屏共享 JS（index + React + 题库路由） | 约 **200 KiB** | 题库页 |
| 首屏 CSS | 约 **8 KiB** | 题库页 |
| 题目页 Markdown/KaTeX 路由 chunk | 约 **148 KiB** | 进入题目页 |
| CodeMirror chunk | 约 **169 KiB** | 进入题目页并挂载编辑器时 |
| KaTeX 字体 | 按公式实际使用加载 | 题面出现公式时 |

首屏约 200 KiB，低于路线图 250 KiB 预算；编辑器/公式字体不进入题库页。Vite 会对 lazy CodeMirror chunk 给出 >500 KiB（未压缩）提示，属预期，后续由 D4 性能预算统一验收。

## 6. 依赖与包体积

D1 新增依赖均为宽松许可证：

| 类别 | 依赖 | 许可证 |
|---|---|---|
| 编辑器 | CodeMirror 6（`codemirror`、lang-cpp、state、view、language、theme-one-dark） | MIT |
| 内容 | react-markdown、remark-gfm、remark-math、rehype-katex、KaTeX | MIT |
| 基础组件 | Radix Dialog / Tabs / Tooltip | MIT |
| 已有运行时 | React、TanStack、Tailwind、Radix Slot、Lucide、Motion、clsx、tailwind-merge | MIT / ISC |
| 已有运行时 | class-variance-authority | Apache-2.0 |
| 工具链 | Vite、Vitest、ESLint、Prettier、jsdom、Testing Library、TypeScript | MIT / Apache-2.0 |

依赖版本由 `pnpm-lock.yaml` 锁定；传递依赖许可证与供应链审查在 D4 发布前复核。

## 7. 当前明确缺口

- Mock 题目数据必须由 D2 的真实 API/数据库替换；当前不包含隐藏测试点。
- Mock 提交由浏览器计时器模拟，不执行代码；D3 接入 Worker/go-judge 后替换，D4 前删除。
- 尚无业务表、迁移、种子数据、匿名 Cookie、限流与服务端代码大小校验（D2）。
- 隐藏测试点、verdict 持久化、任务认领/租约/重试尚未实现（D3）。
- 结果轮询当前是本地 Mock 定时器；真实短轮询与任务恢复在 D4。
- 尚未提交正式 Playwright 测试套件；D4 覆盖完整用户流程。
- 生产部署、Nginx、备份与监控不在 V0.1 范围内。

## 8. 关键决策与安全边界

- **队列**：V0.1 用 PostgreSQL `FOR UPDATE SKIP LOCKED` + 租约替代 Redis Streams；长期架构仍保留 Redis Streams。
- **推送**：V0.1 用短轮询替代 SSE。
- **会话**：匿名 HttpOnly Cookie，数据库只存不可逆摘要；只能读取本会话提交。
- **隔离**：API 永不执行用户代码；Worker 仅经内网访问 go-judge；隐藏测试点绝不出现在公开响应中。
- **Mock 边界**：D1 的题目与提交结果均明确标注 Mock；不得把 Mock 结果当作真实判题证据。
- **草稿**：只保存在当前浏览器，不是云端存储；敏感/公用机器应主动重置。
- **范围**：Demo 默认仅限本地/受控环境，正式公开前必须完成独立隔离与安全评审。

## 9. 下一步（D2）

1. 用 goose 新增 `problems`、`test_cases`、`submissions` 迁移与索引。
2. 写入 8 道种子题、公开样例和隐藏测试点；隐藏数据只存在于数据库。
3. 建立 sqlc 查询与 `GET /api/v1/problems`、`GET /api/v1/problems/:slug`、`POST /api/v1/submissions`、`GET /api/v1/submissions/:id`。
4. 匿名 HttpOnly Cookie、会话哈希、提交归属校验、代码大小与请求限流。
5. 前端移除 Mock 题库数据源，改为 API + TanStack Query；保留现有编辑器、草稿与移动端布局。
6. 提交返回数据库 UUID 与 PENDING 状态；结果页先接真实状态（判题仍由 D3 完成）。
7. 补 Go handler/store 测试、前端契约测试与 D2 验收记录。
