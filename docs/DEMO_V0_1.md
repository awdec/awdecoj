# Modern OJ — Demo V0.1 实施状态与运行手册

> 更新日期：2026-11-25  
> 上位规格：[`../modern_oj_demo_v0_1_spec.md`](../modern_oj_demo_v0_1_spec.md)  
> 总体路线：[`../modern_oj_roadmap_v1.md`](../modern_oj_roadmap_v1.md)

## 1. 阶段状态

| 阶段 | 内容 | 状态 | 完成条件 |
|---|---|---|---|
| D0 | 工程脚手架、Web/API/Worker 骨架、Compose、CI | **已完成（2026-11-25）** | 新环境按 README 可启动，Web 能获取 healthz |
| D1 | 设计系统、题库、题目详情、CodeMirror、草稿 | 下一步 | 可浏览题目、编辑与提交（提交可 Mock） |
| D2 | 迁移、种子数据、真实 API、匿名会话 | 未开始 | 前端不再依赖 Mock；提交返回数据库 ID |
| D3 | go-judge、C++20 编译、测试点判定、任务恢复 | 未开始 | 稳定判定 AC/WA/CE/TLE/RE 并保留结果 |
| D4 | 轮询、结果页、限流、E2E、Compose 验证 | 未开始 | 受控环境完整闭环；重启不丢数据、不永久卡死 |

## 2. D0 交付物

- **Monorepo 骨架**：`apps/web`、`apps/api`、`services/judge-worker`、`db/`、`infra/`、`tests/`。
- **Web**：React 19 + TypeScript strict + Vite 8；TanStack 文件路由与 Query；Tailwind 4 设计 Token；暗色优先主题切换；API 健康状态徽标；`/problems`、`/problems/$slug`、`/submissions/$id` 路由骨架。
- **API**：Go + chi；`GET /api/v1/healthz`；结构化 JSON 日志、请求 ID、恢复、超时、安全响应头、JSON 404/405、优雅退出；handler 单元测试。
- **Worker**：独立进程骨架与配置加载；明确标记判题链路未实现，不伪造任何结果。
- **本地依赖**：`infra/compose.yaml` 启动 PostgreSQL 18（仅绑定 `127.0.0.1`，带健康检查）。
- **开发体验**：`make setup`、`make dev`、`make check`、`make build`；`scripts/dev.sh` 一条命令启动数据库、API 与 Web。
- **CI**：Web lint/format/typecheck/test/build；Go vet/test/build；Compose 配置校验。
- **文档与约定**：根 `README.md`、`AGENTS.md`、本文件、`.env.example`。

## 3. 本地启动

```bash
make setup
make dev
```

访问 <http://127.0.0.1:5173>，右上角应显示 **API 正常**。

| 服务 | 地址 |
|---|---|
| Web | <http://127.0.0.1:5173> |
| API | <http://127.0.0.1:8080> |
| PostgreSQL | `127.0.0.1:5432` |

停止：`Ctrl-C` 结束 API/Web；`make dev-down` 停止数据库容器。

## 4. D0 验收记录

| 检查项 | 命令 | 结果 |
|---|---|---|
| Go 格式 | `gofmt -l .` | 无输出 |
| Go 静态检查 | `go vet ./...` | PASS |
| Go 单元测试 | `go test ./...` | PASS（API health / 404 / 405） |
| Go 构建 | `go build ./...` | PASS |
| Web 依赖安装 | `pnpm install --frozen-lockfile` | PASS |
| Web lint | `pnpm --dir apps/web lint` | PASS |
| Web 格式 | `pnpm --dir apps/web format:check` | PASS |
| Web 类型 | `pnpm --dir apps/web typecheck` | PASS |
| Web 单元测试 | `pnpm --dir apps/web test` | PASS（3 文件 / 10 用例） |
| Web 生产构建 | `pnpm --dir apps/web build` | PASS |
| 完整门禁 | `make check` | PASS |
| Compose 配置 | `docker compose -f infra/compose.yaml config --quiet` | PASS |
| PostgreSQL 健康 | `pg_isready -U oj -d modern_oj` | PASS |
| API 直连 | `curl http://127.0.0.1:8080/api/v1/healthz` | PASS |
| Vite 代理 | `curl http://127.0.0.1:5173/api/v1/healthz` | PASS |
| SPA 入口 | `curl http://127.0.0.1:5173/` | PASS |
| 浏览器渲染 | Chromium headless 打开 `/problems` | PASS：渲染出题库页与 **API 正常** |
| 开发命令生命周期 | `make dev` 后发送 SIGINT | PASS：API 优雅退出，无残留 Vite/Go 进程 |

说明：D0 的浏览器级自动化断言尚未接入 Playwright，计划在 D4 与完整用户流程一起自动化。当前用本机 Chromium headless 验证了 SPA 实际执行、路由渲染与健康请求结果；同时通过 Vite 代理实测前端使用的 `/api/v1/healthz` 路径。

## 5. 依赖与包体积

D0 新增依赖均为宽松许可证，无不兼容条款：

| 类别 | 依赖 | 许可证 |
|---|---|---|
| 运行时 | React、React DOM、TanStack Router/Query、Tailwind CSS、Radix Slot、Lucide、Motion、clsx、tailwind-merge | MIT / ISC |
| 运行时 | class-variance-authority | Apache-2.0 |
| 工具链 | Vite、Vitest、ESLint、Prettier、jsdom、Testing Library、TypeScript | MIT / Apache-2.0 |

- D0 生产构建首屏 JS 约 **130 KiB（gzip）**、CSS 约 **6 KiB（gzip）**，低于路线图 250 KiB 的预算；CodeMirror 尚未加载。
- `motion` 已按确认技术栈安装但 D0 未使用，构建时被 tree-shaking 排除，不进入首屏产物。
- 完整的传递依赖许可证与供应链审查按路线图在 D4 发布前复核；依赖版本由 `pnpm-lock.yaml` 锁定。

## 6. 当前明确缺口

- 题库列表与题目详情仍是 D0 布局骨架，不含真实题目数据。
- CodeMirror 6、草稿保存、提交与轮询尚未实现（D1/D2/D4）。
- PostgreSQL 尚无业务表与迁移（D2）。
- Worker 不认领任务，go-judge 未启用（D3）。
- 匿名 Cookie、限流、隐藏测试数据隔离尚未实现（D2/D3）。
- 生产部署、Nginx、备份与监控不在 V0.1 范围内。

## 7. 关键决策与安全边界

- **队列**：V0.1 用 PostgreSQL `FOR UPDATE SKIP LOCKED` + 租约替代 Redis Streams；长期架构仍保留 Redis Streams。
- **推送**：V0.1 用短轮询替代 SSE。
- **会话**：匿名 HttpOnly Cookie，数据库只存不可逆摘要；只能读取本会话提交。
- **隔离**：API 永不执行用户代码；Worker 仅经内网访问 go-judge；隐藏测试点绝不出现在公开响应中。
- **范围**：Demo 默认仅限本地/受控环境，正式公开前必须完成独立隔离与安全评审。

## 8. 下一步（D1）

1. 完成设计 Token、明暗主题、导航、空态/Skeleton/错误态。
2. 用可替换的 Mock 数据源实现题库列表的搜索、难度筛选与分页。
3. 实现题目详情双栏布局；桌面固定双栏，窄屏 Tab。
4. 按路由懒加载 CodeMirror 6，支持 C++20、字号、主题与 `localStorage` 草稿。
5. 接入 Motion 的列表与状态过渡，尊重 `prefers-reduced-motion`。
6. 补充 Vitest 组件测试与 Playwright 基础流程；验证题库页不加载编辑器依赖。
