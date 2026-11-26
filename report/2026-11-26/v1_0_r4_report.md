# V1.0 R4 阶段验收报告（性能基准、跨浏览器回归与签收）

日期：2026-11-26  
阶段：V1.0 Release Readiness — R4  
对应计划：[v1_0_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v1_0_implementation_plan.md) §5  
发行手册：[RELEASE_V1_0.md](file:///home/awdec/myoj/docs/RELEASE_V1_0.md)

## 1. 交付摘要

1. **混合压测与实时 SSE 基准**：
   - 更新 [loadtest-k6.js](file:///home/awdec/myoj/scripts/loadtest-k6.js)：在 `setup()` 中登录获取鉴权 Cookie，补充 `GET /api/v1/stats/judge-activity` 压测，修正提交创建响应字段为 `submissionId`，并打开 `GET /api/v1/submissions/{id}/events` 验证实时 SSE 流抵达 `FINISHED`。
   - 新增无额外二进制依赖的基准脚本 [bench-mixed-api.py](file:///home/awdec/myoj/scripts/bench-mixed-api.py)，并发执行 10 线程读接口浏览 + 6 次双语言（C++20 / Python 3）提交与 SSE 端到端等待。

2. **Core Web Vitals 与三浏览器 Playwright 回归**：
   - 更新 [playwright.config.ts](file:///home/awdec/myoj/apps/web/playwright.config.ts)：配置 `chromium`、`firefox`、`webkit` 三个测试项目（支持 `E2E_BROWSERS` 按需过滤，默认三浏览器全量运行；`PLAYWRIGHT_CHROMIUM_PATH` 仅作用于 `chromium`）。
   - 新增 [r4-web-vitals.spec.ts](file:///home/awdec/myoj/tests/e2e/r4-web-vitals.spec.ts)：登录后访问 `/`、`/problems`、`/problems/a-plus-b` 并触发交互，通过 `PerformanceObserver` 校验 `LCP <= 2500ms`、`INP <= 200ms`、`CLS <= 0.1`。
   - 修复 [f0-auth.spec.ts](file:///home/awdec/myoj/tests/e2e/f0-auth.spec.ts) 与 [r1-security-and-quota.spec.ts](file:///home/awdec/myoj/tests/e2e/r1-security-and-quota.spec.ts) 在 Firefox 下跳转 `/problems` 后立即触发下一跳 `page.goto` 导致的导航中止竞态（补充 `waitForLoadState("networkidle")`）。

3. **Redis Streams 测试与 `1.0.0` 发布交付**：
   - 新增 [streams_real_test.go](file:///home/awdec/myoj/internal/redisclient/streams_real_test.go)（`TestRealRedisStreamsLifecycle`，由 `REQUIRE_REDIS_TESTS=1` / `TEST_REDIS_URL` 启用），覆盖 `EnsureStreamGroup`、`XAdd`、`XReadGroup`、`StreamStats`、`XAutoClaim` 与 `XAck` 完整生命周期。
   - [version.go](file:///home/awdec/myoj/internal/version/version.go) 与 [package.json](file:///home/awdec/myoj/apps/web/package.json) 版本号升级至 `1.0.0`，完成正式发行说明 [RELEASE_V1_0.md](file:///home/awdec/myoj/docs/RELEASE_V1_0.md)。

## 2. 验收测试与实测结果

### 2.1 实时混合负载与 SSE 压测（`python3 scripts/bench-mixed-api.py`）

针对本机运行中的全栈（`127.0.0.1:8080` API + Judge Worker + `go-judge` + PostgreSQL + `devredis`）实测结果：

| 指标项 | 样本数 | p50 | p95 | 状态 |
|---|---:|---:|---:|---|
| `GET /api/v1/problems?page=1&pageSize=6` | 1680 | 3.92 ms | 5.90 ms | 通过（预算 `< 300 ms`） |
| `GET /api/v1/problems/a-plus-b` | 1680 | 2.59 ms | 4.12 ms | 通过（预算 `< 300 ms`） |
| `GET /api/v1/stats/judge-activity` | 1680 | 2.09 ms | 3.18 ms | 通过（预算 `< 300 ms`） |
| `POST /api/v1/submissions` | 6 | 6.09 ms | 11.65 ms | 通过（`202`） |
| `GET /api/v1/submissions/{id}/events`（SSE TTFB） | 6 | 2.44 ms | 3.26 ms | 通过 |
| 提交→判题→SSE `FINISHED` 端到端 | 6 | 460.01 ms | 666.53 ms | 通过（6/6 `AC`） |

### 2.2 全仓静态检查、单测、构建与 Go 实库测试

1. **宿主机 `make check` 全绿**：
   - `node scripts/sync-openapi-types.mjs --check`：通过
   - `pnpm --dir apps/web lint`（`eslint .`）与 `format:check`（`prettier --check .`）：全部通过
   - `pnpm --dir apps/web typecheck`（`tsc --noEmit`）与 `go vet ./...`：通过
   - `pnpm --dir apps/web test`（Vitest）：`16 passed (16)`，`61 passed (61)`
   - `pnpm --dir apps/web build` 与 `bundle:budget`：构建通过，入口核心图 `150.3 KiB gzip`，最重常规页 `admin.problems._id-Di7fdyr_.js = 158.5 KiB`（远低于 `250 KiB` 预算，`BUNDLE_BUDGET_OK`）
   - `go test ./...` 与 Go 二进制编译（`bin/api`、`bin/judge-worker`、`bin/admin-bootstrap`、`bin/testset-archive`）：全部通过
2. **全量 Go 实库与沙箱验证**：
   - `REQUIRE_DB_TESTS=1 REQUIRE_JUDGE_TESTS=1 REQUIRE_REDIS_TESTS=1 TEST_DATABASE_URL="postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable" go test -count=1 ./...`：全部 16 个有测试的 Go 包通过（含 `TestRealRedisStreamsLifecycle` 与 `TestSandboxRedTeamIsolation`）。

### 2.3 三浏览器回归与 Core Web Vitals 实测（`make test-e2e`）

- 汇总：**48 passed, 3 skipped, 0 failed**（总耗时 `3.1m`）。
- 跳过的 3 个用例为同一用例（[r0-home-and-palette.spec.ts](file:///home/awdec/myoj/tests/e2e/r0-home-and-palette.spec.ts#L66-L74)）在 Chromium / Firefox / WebKit 下因未提供 `OJ_TEST_STUDENT_USERNAME` / `OJ_TEST_STUDENT_PASSWORD` 而执行的条件跳过。
- 各浏览器真实页面 Core Web Vitals 实测（预算：`LCP <= 2500 ms`、`INP <= 200 ms`、`CLS <= 0.1`）：

| 浏览器 | `/`（总览） | `/problems`（题库） | `/problems/a-plus-b`（详情） | 状态 |
|---|---|---|---|---|
| **Chromium** | `LCP 376ms` / `CLS 0.0496` / `INP 80ms` | `LCP 332ms` / `CLS 0.0674` / `INP 80ms` | `LCP 1268ms` / `CLS 0.0447` / `INP 80ms` | 通过 |
| **Firefox** | `LCP 338ms` / `CLS 0` / `INP 56ms` | `LCP 313ms` / `CLS 0` / `INP 48ms` | `LCP 375ms` / `CLS 0` / `INP 48ms` | 通过 |
| **WebKit** | `LCP 578ms` / `CLS 0` / `INP 56ms` | `LCP 386ms` / `CLS 0` / `INP 32ms` | `LCP 601ms` / `CLS 0` / `INP 40ms` | 通过 |

## 3. 边界说明（上线运维阶段按需补充）

- 本次实测环境下 `127.0.0.1:6379` 运行的是 `scripts/dev.sh` 拉起的内置 Go `devredis`；生产采用上游 `redis:7-alpine` 容器时，可按需补跑一次 `REQUIRE_REDIS_TESTS=1 go test -v ./internal/redisclient/...` 复核。
- 若需运行原生 `k6` CLI 压测，可在预发布环境使用更新后的 [loadtest-k6.js](file:///home/awdec/myoj/scripts/loadtest-k6.js) 执行 `k6 run scripts/loadtest-k6.js`。
