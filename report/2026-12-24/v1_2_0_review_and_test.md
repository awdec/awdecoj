# Modern OJ V1.2.0 审查与测试报告

- **日期**：2026-12-24
- **范围**：当前 `develop` 分支工作区（基线 `1d2083d`，全部未提交的 V1.2.0 开发改动，含前后端、数据库迁移 `00016`、E2E 与部署脚本）
- **环境**：仅本机 Dev（`http://127.0.0.1:5173`，API `:8080`，PostgreSQL `:15432`，Redis `:6379`，go-judge `:5050`）；未触碰 Stable 与云端，未提交或推送。
- **审查方式**：双端只读代码审查 + 静态检查与单元/竞态集成测试 + 真实沙箱/并发/重判验收 + 三浏览器 Playwright E2E（165 项）+ 实时 HTTP 探测与浏览器视口/错误态实测。
- **最新状态**：第七节已记录首轮五项阻塞问题的修复。第八节新增四项修复，完整 Dev 回归仍待执行，暂缓发布。
- **首轮修复前结论**：**暂不建议直接打标发布 V1.2.0**。后端真实判题链路、并发、重判优先级与数据库最小权限均通过；但检出 **5 个阻塞项**（含 `decodeJSONBody` 返回 `nil` 导致继续执行写库、`problems.index.tsx` 缩放锚点竞态回归在三浏览器全挂、`?page=` 超界触发 400 且列表吞错/永久加载中、首页 `h-dvh` 在 1280×720 与 375×667 严重裁切、注册双重跳转竞态）及若干重要/轻微问题。

---

## 一、验证执行矩阵

| 验证项 | 命令 / 方式 | 结果 | 关键证据 |
|---|---|---|---|
| 静态检查、契约与单测 | `make check && bash scripts/test_lighthouse_release.sh` | **通过** | OpenAPI 契约、ESLint、Prettier、`tsc --noEmit`、Python 单测、Vitest、`go vet`、`go test ./...`、Web 构建、`BUNDLE_BUDGET_OK`（entry 153.4 KiB gzip，最重常规路由 161.5 KiB / 250 KiB）、6 个 Go 二进制、`VALIDATE_OK`、`RELEASE_SCRIPT_TEST_OK` |
| 隔离 schema DB `-race` 测试 | 迁移 `00001`–`00016` 后运行目标用例 | **通过** | `TestPostgresSubmissionUsernameFiltersAndDetail`、`TestPostgresAppRoleLeastPrivilege`、`TestPostgresListProblemsTagIntersection`、`TestPostgresProblemHiddenAtWrite`（6 子项）、`TestWorkerModeFinishAndRejudgeReset`、`TestWorkerRoleLeastPrivilege`、`TestSummarizeDailyCheckIns*`、`TestPostgresDailyCheckInConcurrencyStreakAndIsolation`（全 DateStyle） |
| Dev 验收 DB 子集 | `dev-verify` 内置 `-run` | **通过** | `apps/api/internal/store`（5.716s）、`apps/api/cmd/backup-tool`（1.676s） |
| 真实沙箱判题 | `verify-judge` | **通过** | `ALL_VERDICTS_PASS`（C++20 IOI AC/WA/CE/TLE/MLE/RE/OLE/large-binary/nul-output、Python3 IOI 全 verdict、`float_eps` C++20 & Python3、C++20 ICPC AC/WA） |
| 并发提交 | `verify-concurrency` | **通过** | `CONCURRENCY_PASS`（10/10 AC） |
| 整题重判优先级 | `verify-rejudge` | **通过** | `REJUDGE_PRIORITY_PASS`（128/128 重判耗时 136.7s；实时延迟 n=15，min 1.62s / median 2.23s / max 5.27s，预算 9.87s） |
| 三浏览器 E2E | `test-e2e`（Chromium / Firefox / WebKit） | **失败（160/165 通过，5 失败）** | 失败集中于 2 个真实回归：`d4-journey.spec.ts:37`（3 浏览器全挂）与 `r0-home-and-palette.spec.ts:152`（Firefox + WebKit 挂） |
| Core Web Vitals | `test-e2e` 内置采样 | **通过** | `/` LCP 630ms / CLS 0 / INP 72ms；`/problems` 384ms / 0 / 48ms；`/problems/a-plus-b` 670ms / 0 / 40ms |
| 实时 HTTP 缺陷探测 | Python 直连 Dev API `:8080` | **已复现 B1** | 415 与尾随 JSON 400 均继续进入 handler 并输出第二段 JSON |
| Playwright 专项复现 | scratch 脚本针对 Dev `:5173` | **已复现 B3/B4/I1/I7** | `/admin/invitations?page=1000001` 永久加载中、`/problems?page=999` 误报、1280×720 与 375×667 首页裁切、375px 顶栏「提交记录」截断、精确题号筛选 `p1001→161` / `P100→0` / `A + B→0` / `%→0` |
| 收尾清理与恢复 | `make dev-prune` + `make dev-status` + `readyz` | **通过** | 题目 `15→9`，`P1001` 提交 `173→99`，总提交 `196→114`，用户 `22→1`，孤立对象 `-27`，旧缓存 `-6`；4 服务 running，`/api/v1/readyz` 200，`ExecStart` 已恢复无临时配额参数 |

---

## 二、阻塞问题（Blocker，发布前必须修复）

### B1. `decodeJSONBody` 在 415 和尾随 JSON 分支返回 `nil`，14 个写接口继续执行并写出第二段响应
- **位置**：`apps/api/internal/httpserver/auth.go:458-483`
- **影响范围**：14 个调用点：`admin_problems.go`（7）、`admin.go`（3）、`auth.go`（3）、`check_in.go`（1）。
- **根因**：
  - `auth.go:459-463`：合法但非 `application/json` 的 `Content-Type`（如 `text/plain`）时 `mime.ParseMediaType` 的 `err` 为 `nil`，写完 415 后 `return err` 返回 `nil`。
  - `auth.go:478-481`：存在尾随 JSON（如 `{...}{}` 或 `{...} 123`）时第二次 `decoder.Decode` 返回 `nil`，写完 400 后 `return err` 返回 `nil`；同时第二次 `Decode` 未处理 `*http.MaxBytesError`。
- **实时复现证据**（Dev `:8080`，`Origin: http://127.0.0.1:8080`）：
  - `POST /api/v1/auth/login`（`Content-Type: text/plain`）返回 HTTP 415，响应体同时包含 `unsupported_media_type` 与 `invalid_credentials` 两段 JSON。
  - `POST /api/v1/auth/login`（`{...}{}`）返回 HTTP 400，响应体同时包含 `invalid_json` 与 `invalid_credentials` 两段 JSON。
  - `POST /api/v1/auth/register`（`{...}{}`）返回 HTTP 400，响应体同时包含 `invalid_json` 与 `invalid_invite` 两段 JSON。
  - 对 `POST /api/v1/me/check-in` 等写接口，这意味着非法请求仍会真正写库。
- **建议修复**：两处分支均改为返回显式非空 `error`（如 `errors.New(...)`），第二次 `Decode` 增加 `*http.MaxBytesError` 判断返回 413，并补 HTTP 单测覆盖 415/尾随 JSON/超体不产生副作用。

### B2. 题库分页 URL 化引入 `ResizeObserver` 锚点竞态回归，三浏览器 E2E 全挂
- **位置**：`apps/web/src/routes/problems.index.tsx:50-96`
- **失败用例**：`d4-journey.spec.ts:37`（Chromium、Firefox、WebKit 全部失败，`1280×720 → 1280×960 → 1280×720` 后首卡期待 `P1004`，连续 15s 均为 `P1001`）。
- **根因**：此前 `page` 是同步 `useState`；改为 URL `?page=` 后，`navigate()` 为异步提交。在 `1280×960` 时 `measure()` 将 `lastPageRef.current` 设为 `1` 并异步导航到 `?page=1`，但中间重渲染仍持有旧 `page=2`，`useEffect`（L50-55）看到 `page !== lastPageRef.current` 先将 `anchorRef` 改为 `6`，下一帧 `page` 变为 `1` 时又看到 `1 !== 2` 将 `anchorRef` 覆盖为 **`0`**；再缩回 `1280×720` 时锚点丢失，回到 `P1001`。
- **建议修复**：将「程序发起的 `navigate`」与「外部 URL 变化（刷新/前进后退）」区分（例如跟踪 pending 导航目标页或在渲染/布局阶段同步 ref），并补上 Back/Forward + 连续 resize 的单测/E2E。

### B3. 非法/超界 `?page=` 触发后端 400，且多个列表组件吞错或永久「加载中…」
- **位置**：
  - `apps/web/src/lib/pagination-search.ts:2-12`
  - `apps/web/src/routes/admin.invitations.tsx:71,147-148`
  - `apps/web/src/routes/submissions.index.tsx:211-217`
  - `apps/web/src/features/submissions/problem-submissions-panel.tsx:115-118`
- **后端约束**：`problems.go:78`、`submissions.go:120`、`admin_problems.go:204`、`admin.go:51`、`admin_rejudge.go:243` 均为 `intQuery(r, "page", 1, 1, 1_000_000)`。
- **实测复现**：
  - `/admin/invitations?page=1000001`：后端返回两次 `400`，页面因未解构 `isError` 永久停在「邀请码列表 加载中…」。
  - `/submissions?page=1000001`：后端返回两次 `400`，未判断 `query.isError`，重试期空白、结束后误渲染「暂无匹配的提交记录」。
  - `/problems/a-plus-b?tab=history&page=1000001`：后端返回两次 `400`，未判断 `listQuery.isError`，误渲染「当前账号在本题暂无匹配的提交记录。」。
- **建议修复**：`parsePageParam` 增加 `<= 1_000_000` 上限（超界回退 `1`）；同时为上述 3 个组件补齐显式 `isError` 错误态与重试/回第 1 页出口。

### B4. 首页 `h-dvh` 缺少最小高度且移动端仍锁屏：1280×720 与 375×667 严重裁切
- **位置**：`apps/web/src/routes/__root.tsx:26`、`apps/web/src/components/site-footer.tsx:11`、`apps/web/src/routes/index.tsx:51-94`、`apps/web/src/features/home/daily-check-in.tsx:148-235`
- **实测复现**：
  - **1280×720**（叠加 `SiteFooter` 后两行各 `257px`）：
    - `全站判题脉搏`：`overflowY: 27px`（底部「近 24 小时 / 峰值」文字被横向拦腰截断）；
    - `每日打卡`：`overflowY: 73px`（「今日已打卡」按钮完全落出可视区）；
    - `近期提交`：`overflowY: 34px`。
  - **375×667**：四张卡片均被压成 **`109px`** 高（`全站判题脉搏` 溢出 `171px`、`每日打卡` 溢出 `221px`、`推荐题单` 溢出 `52px`、`近期提交` 溢出 `182px`），打卡卡片只露出两个数字框，签结果、语录与按钮全部不可见。
  - **问候 `<h1>` 风险**：`index.tsx:60` 设了 `whitespace-nowrap` 且无 `min-w-0 truncate`，长昵称（上限 64 字符）在 375px 可撑破视口。
- **建议修复**：移动端取消首页 `h-dvh` 锁屏，桌面端改用 `lg:has-[.home-dashboard]:h-dvh lg:has-[.home-dashboard]:min-h-[...]` 并紧凑化 `DailyCheckInCard` / `JudgePulse` 间距（或取消强制锁屏允许自然滚动）；问候行增加 `min-w-0 truncate` / 换行保护。

### B5. 注册后双重 `navigate("/problems")` 竞态，Firefox/WebKit 打断后续导航
- **位置**：`apps/web/src/routes/register.tsx:30` 与 `apps/web/src/routes/__root.tsx:76-78`
- **失败用例**：`r0-home-and-palette.spec.ts:152`（Firefox 报 `<unknown error>`，WebKit 报 `Navigation to "http://127.0.0.1:5173/" is interrupted by another navigation to "http://127.0.0.1:5173/problems"`）。
- **根因**：`register()` 更新 `user` 后，`AuthGuard` 立即触发 `navigate({ to: "/problems" })`，而 `RegisterPage.handleSubmit` 紧接着又调用一次 `navigate({ to: "/problems" })`。第一次已满足测试 `toHaveURL(/\/problems/)`，第二次在浏览器执行 `page.goto("/")` 时抢占并打断导航。
- **建议修复**：统一由一处负责注册/登录后的跳转（移除 `register.tsx` 或在 `AuthGuard` 侧避免重复触发，并用 `replace: true`）。

---

## 三、重要问题（Important）

### I1. 375px 移动端顶栏导航横向截断「提交记录」
- **位置**：`apps/web/src/components/site-header.tsx`
- **实测证据**：375×667 下 `header nav` 的 `scrollWidth: 164`、`clientWidth: 115`（截断 49px）；截图可见「提交记录」仅剩半个「提」字，且无滚动指示。

### I2. 每日打卡可经切换 `timeZone` 刷出多天记录与连续天数
- **位置**：`apps/api/internal/httpserver/check_in.go:83-93,165-205`、`apps/api/internal/store/checkins.go:56,64-66`、`db/migrations/00016_daily_check_ins.sql:2-11`
- **问题**：客户端可在 1 秒内切换 `Etc/GMT+12` 至 `Pacific/Kiritimati`（约 26h 跨度）连续打卡 3 次，写入未来日期并虚增 `totalDays`/`streakDays`；表结构未存 `time_zone`，也无最小间隔约束。

### I3. `backup-tool` 核心表清单遗漏 `daily_check_ins`
- **位置**：`apps/api/cmd/backup-tool/main.go:67-81`
- **问题**：`coreTables` 仍只有 13 张旧表，遗漏迁移 `00016` 新增的 `daily_check_ins`，备份统计 `db_snapshot_stats.json` 不会校验该表行数。

### I4. `DailyCheckInCard` 后台刷新失败清空已有结果，且 `aria-label` 覆盖签结果读屏
- **位置**：`apps/web/src/features/home/daily-check-in.tsx:68,112-119,150,192,230`、`daily-check-in.test.tsx:245`
- **问题**：
  - `checkInQuery.isError` 优先级高于 `status`，60s 轮询或打卡后二次 `GET` 偶发失败（如 429）会把已展示的运势/语录/统计整卡替换为错误文案；`showMutationError` 吞掉 429/401/400 具体原因。
  - `<span aria-label="今日签结果">{today.fortune}</span>` 覆盖读屏器对「大吉/吉/凶/大凶」的播报。
  - 源码监听 `document` 的 `visibilitychange`（且未判 `visibilityState === "visible"`），单测 L245 派发到 `window`，未覆盖组件自身回调。

### I5. 顶栏用户菜单仅 hover/focus 展开：触屏无顶栏 `/admin` 入口，`Escape` 丢焦点，ARIA 语义冲突
- **位置**：`apps/web/src/components/site-header.tsx:105-193`
- **问题**：触屏点击 `<Link>` 直接跳个人中心并关闭菜单，管理员无法从顶栏进入 `/admin`；`Escape` 隐藏菜单未将焦点归还触发器；`<Link>` 承载 `aria-expanded` / `aria-controls` 但行为是跳转。调整语义时需同步 `tests/e2e/admin-navigation.spec.ts` 与 `r0-home-and-palette.spec.ts`。

### I6. 越界页码 `page > totalPages` 未纠偏、筛选未入 URL、`admin.invitations` 高度微变重置页码
- **位置**：`apps/web/src/routes/problems.index.tsx`、`admin.invitations.tsx:57-63,144` 及其余 4 个分页列表
- **实测证据**：`/problems?page=999` 返回 `200` 与 `共 9 道题`，界面却误报「没有匹配的题目 — 试试更换关键词、难度或标签。」且分页条 `1 2 3` 无高亮。
- **其他问题**：`admin.invitations.tsx` 视口高度微变（软键盘/DevTools）即把 `?page=2` 重置回第 1 页，且 `overflow-hidden` 在矮视口可能裁切卡片；各列表筛选词未写入 URL，刷新保留 `?page=2` 会刷出全量数据的第 2 页。

### I7. `problems.$slug.tsx` 历史回填语言与 URL `?lang=` 不一致
- **位置**：`apps/web/src/routes/problems.$slug.tsx:124,361-379`
- **问题**：带 `?lang=python3&tab=history&page=2` 回填 C++20 提交后，URL 仍保留 `?lang=python3`，刷新后按 `key` 重新挂载回 Python 3。

### I8. 最小权限集成测试直接运行在 `oj_dev` 会重置集群级角色密码
- **位置**：`apps/api/internal/store/postgres_least_privilege_test.go:96-102`（及 `worker` 同类测试）
- **实测影响**：本轮审查初段直接针对 `oj_dev` 运行上述测试后，`migrations.ProvisionRoles` 将集群级 `oj_app`/`oj_worker`/`oj_migrator` 密码改写为开发默认值，导致运行中的 `myoj-dev-api.service` 重启时报错 `SASL auth failed (SQLSTATE 28P01)`（已通过 `make dev-restart` 同步密钥恢复）。`make dev-verify` 已用 `-run` 规避，但建议在文档/测试前置检查中显式提示或使用独立临时实例。

### I9. 版本元数据、发布脚本与静态资源待对齐
- **版本未升版**：`internal/version/version.go`、`apps/web/package.json`、`apps/web/src/lib/app-info.ts`、`contracts/openapi.yaml`、`apps/web/src/features/info/changelog-data.ts` 仍为 `1.1.0`；`apps/web/src/routes/changelog.tsx:61` 硬编码 `V1.1.0` 未引用 `APP_VERSION`；`about.tsx:33` 已介绍「每日打卡」但徽章仍显示 `v1.1.0`；`tests/e2e/info-pages.spec.ts:18-19` 硬编码 `v1.1.0`。
- **部署脚本**（`scripts/lighthouse-release.sh:72,81,90-108,125`）：仍为 v1.1.0 专用，未重建 `judge-rootfs-init`，硬编码 `-U postgres -d modern_oj`，迁移期间未停 `api`，`pg_dump` 失败会残留半成品 `.dump`，未对渲染出的 `ops.sh` 执行 `bash -n`。
- **重复与滞留资源**：
  - `apps/web/src/assets/logo.jpg`（本地权限 **`0600`**，26394 bytes，SHA-256 `bced5a251192de582193c758c0ef699afb88040c666aa154d5edaf39116076f4`）与 `apps/web/src/assets/author-avatar.jpg`（`0644`）完全相同且全仓无引用；
  - 仓库根目录存在未跟踪 `generated_images/`（6 张 PNG，6.7 MB），提交前应确认排除。
- **包体积预算盲区**：`scripts/check-bundle-budget.mjs:49` 的 `ROUTE_CHUNK` 未匹配 `changelog` 与 `about`（当前预算实际通过，但新增公开路由未纳入监控）。

### I10. E2E 测试脆性与覆盖缺口
- `tests/e2e/submissions-username.spec.ts:113-115`：`fill("p1001")` 后未等待防抖与响应即断言首行含 `P1001`，存在假阳性竞态。
- `tests/e2e/pagination-refresh.spec.ts`：强依赖特定库内数据量；`admin.invitations` 与 `admin.rejudge` 用例仅断言出站请求与 URL，未断言响应 200 和列表渲染；缺少非法/超界 `?page=`、Back/Forward、resize、`?lang=` 回填覆盖。
- `tests/e2e/r0-home-and-palette.spec.ts:106,197,202`：仅测 `390×844` 未测 `375px`，未断言首页卡片不压扁，`fontFamily` 字符串检查无法证明系统实际渲染楷体。
- `tests/e2e/admin-navigation.spec.ts`：未测触屏/375px 进入 `/admin` 及未登录访问 `/admin` 的 `?redirect=`。

---

## 四、轻微问题（Minor）

1. **打卡后端细节**：`ListDailyCheckInsByUser` 无分页/上限（60s 轮询）；`LockDailyCheckInUser` 使用 32 位 `hashtext`；`CreateDailyCheckIn` 在开事务后才校验日期格式；同日重复 POST 仍消耗 CSPRNG；`CheckInLimit` 硬编码 30/min 且 GET/POST 共享桶、未导 Prometheus；`contracts/openapi.yaml` 的 `POST /api/v1/me/check-in` 漏标 `413`。
2. **精确题号查询**：`db/queries/{submissions,users}.sql` 的 `UPPER(p.code) = UPPER(...)` 无法利用大小写敏感唯一索引；`apps/api/internal/store/storetest/memory.go:503-505` 未过滤 `ProblemQuery`。
3. **脚本与构建**：`scripts/lighthouse-pack.sh:7-16` 提示语与分支条件不一致且第 12 行静默 `exit 1`；`scripts/lighthouse-release.sh:112` `wget` 缺 `-T 5`；`scripts/local_env.py:54` `PRUNE_DEV_SQL` 的 `setter_[a-z0-9]+$` 略宽；`infra/Dockerfile.api:8` `grep -q` 建议改 `>/dev/null`。
4. **前端交互细节**：
   - `command-palette.tsx:135` 对 `problem_setter` 暴露了无权关键词「邀请码」；右上角关闭 `X` 与 `<kbd>Esc</kbd>` 重叠（既有）。
   - `problems.$slug.tsx:606-633` 左侧「题面 / 我的提交」缺 `tablist` / `tab` / `aria-selected`。
   - `admin.invitations.tsx` 分页提前高亮目标页且未渲染创建/停用 mutation 错误态；`admin.problems.index.tsx` 与 `admin.rejudge.tsx` 未启用 `keepPreviousData`。
   - 搜索防抖期间非第 1 页输入会先按旧关键词发一次第 1 页请求，再发防抖请求。
   - 首页问候日期未随午夜刷新；`site-header.tsx` 登出按钮缺 `aria-label="登出"`（既有）。
   - 应用根未包 `<MotionConfig reducedMotion="user">`，当前新增动效均手动调了 `useReducedMotion()`；`profile-heatmap.tsx` 未复用 `getEntryInitial`。
   - 打卡签文字对比度在亮/暗模式 `bg-muted/15` 底均通过 WCAG AA（亮色最低 `凶` 4.68:1，暗色最低 `凶` 6.77:1）。既有 `JudgeModePillToggle` IOI 态白字配 `bg-blue-500` 约 3.76:1（12px 小字低于 4.5:1）。
   - `about.tsx:51`「提交记录查看，个人主页提供……」句式与其余卡片不齐。

---

## 五、已确认正常的重点项

- SQL 参数化、鉴权、CSRF、`Cache-Control: private, no-store`、`oj_app` 对 `daily_check_ins` 仅 `SELECT/INSERT` 最小权限、无新增硬编码密钥。
- OpenAPI 与 `apps/web/src/lib/api-contract.gen.ts` 一致。
- 打卡签权重（`0.1/0.2/0.4/0.3`）、5 条语录、`tzdata` 内嵌与 DateStyle 无关性。
- `/submissions` 题号精确大小写不敏感匹配（`p1001` 命中 161，`P100`/`A + B`/`%` 均返回 0）。
- `/about` 与 `/changelog` 在 375×667 下无横向溢出（`overflowX: 0`）。
- 真实沙箱 C++20/Python3 ICPC/IOI、`float_eps`、并发提交、重判优先级、核心 Web Vitals 全部达标。

---

## 六、建议修复顺序

1. **先修阻塞项 B1–B5**：`decodeJSONBody` 返回错误 + 单测 → `problems.index.tsx` 缩放锚点竞态 → `parsePageParam` 上限与 3 个列表错误态 → 首页响应式高度与 `<h1>` 保护 → 注册双重跳转竞态。
2. **再修高价值重要项**：375px 顶栏截断（I1）、打卡时区刷天约束（I2）、`backup-tool` 补 `daily_check_ins`（I3）、打卡卡片刷新保值与读屏（I4）、越界页码纠偏与 `?lang=` 同步（I6/I7）。
### 3. 发布 V1.2.0 前收口
- 同步版本号与 `changelog-data.ts`、删除重复 `logo.jpg` 并排除 `generated_images/`、更新 `check-bundle-budget.mjs`、加固 `submissions-username.spec.ts` 等 E2E，重新跑通 `make check`、`OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify` 与 `make dev-prune`。

---

## 七、修复与回归验证补充（2026-12-24 20:58）

本轮已修复 **B1–B5**、**I1–I7**、**I8（测试注释警示）**、**I9（部分：`check-bundle-budget.mjs` 与 `changelog.tsx`）** 及 **I10（`submissions-username.spec.ts` 竞态、`admin-session.ts` 导航等待、`pagination-refresh.spec.ts` 重判批次 mock）**。

### 关键修复明细
1. **B1 `decodeJSONBody`**（`apps/api/internal/httpserver/auth.go`）：415 与尾随 JSON 分支改为返回显式非空 `error`，第二次 `Decode` 补充 `*http.MaxBytesError` → 413；补充 `TestDecodeJSONBodyRejectsNonJSONAndTrailingJSONWithoutSideEffects`。
2. **B2 题库缩放锚点竞态**（`apps/web/src/routes/problems.index.tsx`）：增加 `pendingPageRef` 区分程序发起的异步 `navigate` 与外部 URL 变更，防止中间重渲染将 `anchorRef` 清零。
3. **B3 `?page=` 上限与错误态**（`apps/web/src/lib/pagination-search.ts` + 6 个分页路由 + `problem-submissions-panel.tsx`）：新增 `MAX_PAGE_PARAM = 1_000_000`；查明并修复 TanStack Router `validateSearch` 返回 `{}` 时与原始 `parentSearch` 合并保留 `page=1000001` 的根因（6 个路由统一显式返回 `page: undefined` / `scope: undefined` / `tab: undefined` / `lang: undefined`）；补齐 `admin.invitations`、`submissions.index`、`problem-submissions-panel` 的显式 `isError` 错误态。
4. **B4 首页响应式布局**（`__root.tsx`、`index.tsx`、`daily-check-in.tsx`）：首页仅桌面端启用 `lg:has-[.home-dashboard]:h-dvh lg:has-[.home-dashboard]:min-h-[840px]`，取消移动端锁屏并微调卡片间距；问候 `<h1>` 增加 `min-w-0 truncate`。
5. **B5 注册跳转竞态**（`register.tsx`、`__root.tsx`、`tests/e2e/admin-session.ts`）：移除 `register.tsx` 重复 `navigate`，由 `AuthGuard` 统一 `replace: true` 重定向；`registerRegularUser`/`registerProblemSetter` 等待「题库」标题可见后再继续后续跳转。
6. **I1 375px 顶栏截断**（`site-header.tsx`）：保持 `36px` logo，移动端紧凑化导航与按钮内边距，提交入口以 `提交<span className="sr-only sm:not-sr-only">记录</span>` 兼顾宽度与无障碍名称。
7. **I2 打卡时区切换刷天**（`apps/api/internal/store/checkins.go`、`httpserver/check_in.go`、`storetest/memory.go`）：零迁移防刷——同一用户在请求时区下若已存在 `checked_at` 落于同一本地日但 `check_in_date` 不同的记录，则返回 `409 already_checked_in`；前置校验日期格式；补充 `TestDailyCheckInBlocksTimezoneHoppingOnSameDay`。
8. **I3 `backup-tool`**（`apps/api/cmd/backup-tool/main.go`）：`coreTables` 补入 `daily_check_ins`。
9. **I4 打卡卡片刷新保值与读屏**（`daily-check-in.tsx`）：仅 `!status && checkInQuery.isError` 时整卡报错，已有数据时展示内联刷新失败提示；细分 429/401/409 错误文案；移除 `<span>` 上覆盖签结果的 `aria-label`（改用 `data-testid="daily-check-in-fortune"`）；`visibilitychange` 增加 `visibilityState === "visible"` 判断。
10. **I5/I6/I7**：`site-header.tsx` 补 `Escape` 焦点归还触发器与登出 `aria-label`；6 个分页视图补齐 `page > totalPages` 自动纠偏，`admin.invitations` 缩放改按偏移重算并改用 `overflow-y-auto`；`problems.$slug.tsx` 同步 URL `?lang=` 并为左栏「题面 / 我的提交」补 `tablist` / `tab` / `aria-selected`。
11. **I9/I10 部分**：`check-bundle-budget.mjs` 纳入 `about|changelog`；`changelog.tsx` 副标题引用 `APP_VERSION`；修复 `submissions-username.spec.ts` 精确筛选竞态；`d4-journey.spec.ts` 与 `pagination-refresh.spec.ts` 对齐 `role="tab"`；`admin rejudge` 分页测试 mock 含数据行的 `totalPages: 2` 响应。

### 修复后验证结果
- `make check`：**通过**（OpenAPI、ESLint、Prettier、TypeScript strict、Vitest 38/38 · 186/186、Python、`go vet`/`go test ./...`、Web build、`BUNDLE_BUDGET_OK` 监控 `about` 157.3 KiB 与 `changelog` 159.5 KiB、6 个 Go 二进制）。
- 实时 HTTP 探测（`127.0.0.1:8080`）：`text/plain` 415 与 `{...}{}` 400 均仅返回单段 JSON 错误。
- Playwright 专项复现（`127.0.0.1:5173`）：3 个 `?page=1000001` 路由均直接请求 `page=1` 返回 200；`/problems?page=999` 自动纠偏至 `page=3`；1280×720 与 375×667 首页四卡均 `overflowY: 0`；375px 顶栏 `124/124` 无截断。
- 真实沙箱与队列（`dev-verify` 前半段）：`store`/`backup-tool` DB 测试通过，`ALL_VERDICTS_PASS`、`CONCURRENCY_PASS`、`REJUDGE_PRIORITY_PASS`（128/128，实时 max `3.45s` / 预算 `9.26s`）。
- 三浏览器 E2E 回归：受影响的 `brand`、`d4-journey`、`editor-visual-and-behavior`、`admin-navigation`、`submissions-username`、`pagination-refresh`、`r0-home-and-palette`、`info-pages` 全部在 Chromium / Firefox / WebKit 上通过（含 `task-903` 67/72 排除已修 2 项 + `task-918` 27/27 + `info-pages`）。

### 仍保留的发布前待决策事项
- 仓库版本元数据仍为 `1.1.0`（待明确发布 V1.2.0 时统一升级 `version.go`、`package.json`、`app-info.ts`、`openapi.yaml`、`changelog-data.ts` 及 `info-pages.spec.ts`）。
- 重复未使用资源 `apps/web/src/assets/logo.jpg`（权限 `0600`）与根目录未跟踪 `generated_images/`（6.7 MB）未擅自删除。
- `scripts/lighthouse-release.sh`（v1.1.0 专用脚本）与 `site-header.tsx` 触屏独立展开按钮（需同步变更 `expectSameWidth` 与 ARIA 契约）留待发布或下轮设计确认。

## 八、第二轮复核（2026-12-24）

验收标准：同一日期已有记录优先返回原签，切换时区造成的新增冲突仍返回 409。打卡成功后即使刷新失败也要保留本日结果，跨日不得覆盖新状态。409 时不再引导重试。JSON 对象接口拒绝顶层 null。补全打卡 POST 的错误响应契约，无迁移。

### 复现和修复

以下四项均先添加失败用例，修复后通过。

| 问题 | 修复与回归依据 |
| --- | --- |
| 两条记录映射到同一本地日时，数据库分支可能拒绝已有日期的重放 | 日期完全匹配优先于时区冲突，覆盖两种行顺序。保留新日期冲突保护。新增 PostgreSQL 集成用例 TestPostgresDailyCheckInTimezoneReplay，待有数据库时执行。 |
| POST 成功后 GET 刷新失败，卡片仍显示未打卡 | 同一服务端日期内使用成功响应兜底，验证签语、总天数和禁用状态。 |
| 409 后仍提示重试打卡 | 解释时区冲突并禁用重复操作，保留普通网络故障的重试入口。 |
| 顶层 null 被解析为零值对象 | 统一返回 400 invalid_json，验证错误码与无写入。OpenAPI 补录打卡 409 和 413。 |

### 本轮执行结果

- 通过 OpenAPI 一致性、ESLint、Prettier、TypeScript、Vitest 38 个文件共 188 项、Python 26 项、go vet、打卡与 JSON 专项 go test -race、make build、体积预算、发布脚本离线校验和 git diff --check。
- make check 未通过。当前执行环境禁止创建 TCP 监听，httptest 与内存 Redis 无法启动。单独排除 16 个依赖监听的用例后，go test -count=1 按顶层测试统计通过 133 项，另有 33 项按测试条件跳过。未改动常规测试命令。
- make dev-check 无法写入 Dev 锁文件，Docker 套接字不可用。未在本轮重跑数据库、真实判题、并发、重判及三浏览器 E2E。第七节仅为此前记录。恢复 Dev 权限后需执行 make check、隔离库新增用例、OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify，验收后按约定执行 make dev-prune 并确认配额恢复。
- 版本仍为 1.1.0，未发布。第七节提到的 logo.jpg 已在本轮开始前标为删除，工作区未见 generated_images 目录。
