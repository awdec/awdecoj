# HUSTOJ-lite 前端现代化重构 · 分批落地计划

- 文档状态：**已评审并作为执行台账持续回填**（§8 记录 B0–B4 实际状态与 G1 / G2 签认）；本文主体为批次拆分与已冻结的验收口径，实际进度一律以 §8 为准
- 编写日期：2026-11-20
- 上游方案：[前端现代化重构方案](frontend-modernization-plan.md)（下称「主方案」，其 §13 为 Phase 0–5 路线图）
- 适用范围：主方案所述前台六个关键页面及公共壳；后台管理、判题核心、数据库结构、已移除功能均不在任何批次内
- 本文解决：把 Phase 级路线拆成 **12 个可独立交付、独立灰度、独立验收、独立回滚的批次（B0–B11）**，并补齐主方案中尚未细化、但实施前必须定型的工程决策

---

## 1. 分批原则

1. **一批一开关**：每个批次对应一个或一组 `frontend_v2.<page>` 服务端开关；关闭开关即回到旧模板，不依赖重新构建旧前端、不依赖数据库回滚。
2. **风险递增**：无用户可见变化的基础设施与契约先行 → 只读页面 → 竞赛/用户页面 → 写操作与提交链路 → 最后才清理旧代码。
3. **契约先于实现**：任何页面消费的 DTO、错误结构、权限字段，必须在更早批次冻结并通过契约测试；不允许「边写页面边改接口」。
4. **依赖最小化**：批次间只依赖稳定产物（契约、组件、开关框架），不依赖另一个未完成批次的临时实现；可并行的批次明确标注。
5. **每批自带回滚点与验收清单**：验收项必须可勾选、可复测；不通过则不进入下一批次。
6. **不把高风险集中在一批**：提交页、判题状态、会话保活、一次性 CSRF 拆开处理；比赛进行中不切换榜单与提交链路。
7. **不在批次内夹带范围外改动**：不改判题结果编号、排名算法、比赛规则、第三方资源目录内部文件，不改后台外观。

## 2. 批次总览

| 批次 | Wave | 名称 | 对应 Phase | 前置依赖 | 规模 | 风险 | 可独立上线 | 灰度开关 |
|---|---|---|---|---|---|---|---|---|
| B0 | W0 地基 | 基线冻结与回归资产 | P0 | — | M | 低 | 是（无运行时改动） | 无 |
| B1 | W0 地基 | 工程底座、部署接入与灰度框架 | P0/P1 | B0 | L | 中 | 是（开关全关） | 框架级 |
| B2 | W1 竖切 | 设计系统与公共壳组件库 | P1 | B1 | L | 中 | 是（仅组件） | 无 |
| B3 | W1 竖切 | 首页首个竖切与质量门禁 | P1 | B1、B2 | M | 中 | 是 | `frontend_v2.home` |
| B4 | W1 竖切 | 判题状态 DTO 与轮询协议样板 | P1/P4 前置 | B1 | M | 中 | 是（无可见变化） | 无 |
| B5 | W2 读题 | 题目列表 | P2 | B2、B4 | M | 中 | 是 | `frontend_v2.problem_list` |
| B6 | W2 读题 | 题目详情与内容渲染链 | P2 | B2、B5 | L | 中高 | 是 | `frontend_v2.problem` |
| B7 | W3 竞赛 | 榜单（ACM / OI 展示层） | P3 | B2、B4 | L | 高 | 是 | `frontend_v2.rank`（acm/oi 分开） |
| B8 | W3 竞赛 | 用户中心 | P3 | B2 | M | 中 | 是 | `frontend_v2.user` |
| B9 | W4 提交 | 提交工作区（编辑与本地能力） | P4 | B2、B4、B6 | L | 高 | 是（仅测试环境） | `frontend_v2.workspace` |
| B10 | W4 提交 | 正式提交、判题状态与会话安全 | P4 | B4、B9 | L | 极高 | 是（严格灰度） | `frontend_v2.submit` / `status` 等 |
| B11 | W5 收尾 | 旧代码退场、文档与移交 | P5 | 全部 | M | 中 | 是 | 默认启用 + 保留回退 |

**并行关系**：B2 与 B4 可并行；B3 依赖 B2 但契约部分可与 B4 并行；B5 与 B4 可并行（B5 不消费状态 DTO，但共用开关框架）；B7 与 B8 可并行；B9 与 B7/B8 可并行（不同页面）。B10 与 B11 必须串行。

## 3. 依赖与门禁

```text
W0 地基        B0 ──> B1 ──────────────┬──────────────────────────┐
                   │                    │                          │
W1 首个竖切        ├──> B2 ──> B3       │                          │
                   └──> B4 ─────────────┼───────────┐              │
                                        │           │              │
W2 读题                    B5 ──> B6 ───┤           │              │
                                        │           │              │
W3 竞赛                    B7 ──────────┤           │              │
                           B8 ──────────┤           │              │
                                        │           │              │
W4 提交                    B9 <─────────┘  B10 <────┘ <── B4       │
                                             │                     │
W5 收尾                                    B11 <────────────────────┘

G1 门禁（B1 → W1）：构建可复现、开关关闭时线上零变化、回滚手册演练通过
G2 门禁（B3 → W2）：首页灰度指标达标、无 P0 缺陷、监控与告警可用
G3 门禁（W3 → B9）：提交链路专项评审（安全 / 权限 / 回滚演练 / 压测）签认
G4 门禁（B10 → B11）：提交与状态全量稳定一个观察周期，旧代码引用清单确认
```

**门禁规则**：G1、G3 为硬门禁，必须书面签认；G2、G4 为指标门禁，数据达标即可放行。任何门禁未通过时，后续批次不得开工，但已上线批次可继续独立维护。

## 4. 实施前必须定型的工程决策

主方案给的是逻辑架构，下列物理形态未细化；**D1–D8 必须在 B1 开工前定型**，否则后续批次会返工。

| 编号 | 决策项 | 默认建议 | 定型批次 | 关键约束 |
|---|---|---|---|---|
| D1 | `/api/v1` 物理入口形态 | **扁平 PHP 文件**：`src/web/api/v1/session.php`、`home.php`、`problems.php` 等，资源 ID 走 query 参数（`?id=1000`），不采用 `/problems/{id}` 路径参数 | B1 | 当前 Nginx 为 `try_files $uri $uri/ /index.php?$query_string`、PHP 文件直接执行；REST 风格路径需新增 rewrite 并同步 `install.sh` 与开发实例配置，改动面大。主方案 §6.1 的路径视为**逻辑资源名**，物理映射以本表为准 |
| D2 | 构建产物进入部署的方式 | CI 执行 `npm ci && npm run build`，产物（`src/web/static/app/` 含 manifest 与 hash 资源）随发布包交付；**生产机不安装 Node、不执行构建**；`install.sh` 的 rsync 同步清单显式包含 `static/app/`，且继续排除 `node_modules/` | B1 | 部署是 rsync 镜像同步、无前端构建步骤；产物缺失时 PHP 必须能降级（见 D4） |
| D3 | 页面级开关的存放与缓存键 | 新增独立配置文件（仓库只提交 `.example` 模板，不提交真实配置）；开关状态必须参与 `cache_start.php` 的缓存键，或灰度页面响应声明 `private, no-store` | B0/B1 | `include/db_info.inc.php` 是运行时凭据文件、仓库只有 example；`$OJ_NAME` 是会话/CSRF/缓存键前缀，开发实例 `MYOJ-DEV` 不能硬编码丢失；否则灰度用户会拿到另一版本的共享 HTML 缓存 |
| D4 | manifest loader 失败降级 | PHP 读取 Vite manifest 失败、入口缺失或 JSON 解析失败时，**不输出任何新脚本/样式**，仅渲染旧模板并记录一条错误；绝不留下空白页 | B1 | `header.php` 输出 `<base href="/">`，新资源一律用根绝对路径，避免 base 影响相对路径 |
| D5 | 新 API 与页面 HTML 缓存隔离 | 所有 `/api/v1/*` 端点不引入 `cache_start.php`；响应按资源显式设置缓存头，个性化/权限敏感响应 `private, no-store` | B1/B4 | `cache_start.php` 按 URI/会话/IP 生成共享 HTML 缓存；直接复用会把 JSON 或跨用户数据串缓存 |
| D6 | CSRF 与会话保活的迁移时机 | B2/B3 公共壳改造时**保留** footer 的 session iframe 与 `theme/js.php` 的 form/`#csrf` 行为；到 B10 才用具备 401/403、停用账号、网络失败、页面可见性处理的同源适配器替换 | B2 / B10 | `api/csrf.php` 返回 hidden input HTML、token 一次性消费、会话最多存 10 个；`api/session.php` 每 300 秒刷新；`?spa` 不是 SPA、`api/service.php` 固定 404 均不复用 |
| D7 | 公共壳与后台的解耦边界 | 每批次改动 `theme/header.php` / `footer.php` / `css.php` / `js.php` 后，必须跑后台代表性页面视觉回归；B11 之前不删除任何前台全局样式或表单脚本 | 全批次 | 后台 `admin/admin-header.php`、`admin/menu2.php` 仍加载前台主题 CSS 与全局脚本，且叠加 Bootstrap 2/3 |
| D8 | 回归环境 | 使用 `docs/development-instance.md` 的第二套实例（`127.0.0.1:8080`、库 `myoj_dev`、判题 home `/home/judge-dev`、`OJ_NAME=MYOJ-DEV`）做批次验证；生产与 dev 的开关配置相互独立 | B0 | 判题端到端需先建题 + 传数据；`db.sql` 头两行写死 `jol`，导入 dev 需 sed 替换 |

> 评审时如否决某项默认建议，需在台账中记录替代方案与影响批次；D1、D3、D5 涉及部署配置与缓存安全，不允许「先写页面后补」。

## 5. 批次明细

### B0 · 基线冻结与回归资产（W0 / Phase 0）

**目标**：把「现状」变成可重复测量、可复测的事实基线，且不改动任何运行时代码。

**范围**：In — 清单、矩阵、基线数据、用例、契约草案、规范评审。Out — 不改 PHP/JS/CSS、不装依赖、不新增端点。

**关键任务**
1. 固化现状清单：主 URL、`/pages/...` 与 `/api/...` 路径、`docs/migration/legacy-redirects.conf` 旧根路径 301 及查询串透传、表单目标、深链与锚点。
2. 权限矩阵：游客、普通用户、本人、管理员、source_browser、比赛创建者 × 公开/私有密码比赛、未开始/进行中/已结束、NOIP、封榜、子网限制、个人限时赛、源码/CE/RE 可见性。
3. 基线采集：Web Vitals（LCP/INP/CLS）、首屏资源量、`api/status-ajax.php` 轮询请求量与退避曲线、主要接口响应体积、慢网档位下的主链路耗时；数据规模与浏览器/设备矩阵一并冻结。
4. 回归用例库：登录、找题、读题、草稿恢复、测试运行、提交、判题终态、CE/RE/WA/diff、榜单、资料修改、旧 URL 301、Markdown XSS、RE 富文本消毒、会话过期。
5. `/api/v1` OpenAPI 草案：资源、字段、结果枚举、分页、错误结构（`code`/`message`/`request_id`/`fields`）、400/401/403/404/409/429/500 语义。
6. 设计冻结：设计令牌、浅/深主题、动效令牌与场景矩阵、减少动态效果策略、六类页面高保真原型（含空/错/加载/无权限态）。
7. 冻结 D1–D8 的决策结论、依赖版本（Vue/Vite/TanStack Query/Pinia/测试工具）、性能预算与验收口径。

**交付物**：基线报告、路由与权限矩阵、回归用例库、OpenAPI 草案、设计令牌表、动效规范、浏览器矩阵、决策记录、回滚演练脚本 v1。

**验收标准**
- [ ] 基线可在同一环境重复测量，两次结果偏差在约定阈值内，测量脚本与数据规模已归档。
- [ ] 权限矩阵与旧根路径 301 清单经逐项核对无遗漏，含查询串透传用例。
- [ ] OpenAPI 草案覆盖主方案 §6.1 全部资源，错误结构与状态码语义明确。
- [ ] 六类页面原型、设计令牌、动效规范通过评审；D1–D8 有书面结论。
- [ ] 全部产出为文档/测试资产，`git status` 中无运行时代码改动。

**回滚**：删除新增文档/测试资产即可，无运行时影响。

**风险**：低。主要风险是基线环境与实际部署不一致 → 在 D8 的 dev 实例上采集，并标注生产复核项。

---

### B1 · 工程底座、部署接入与灰度框架（W0 / Phase 0–1）

**目标**：建立可复现构建与「一键回退」的开关框架；本批上线后线上行为应**完全不变**。

**范围**：In — 构建链、产物规则、manifest loader、开关框架、错误降级与遥测骨架、CI 门禁、部署文档。Out — 不写页面组件、不新增业务 API、不改现有模板外观。

**涉及文件**
- 新增 `src/web/frontend/`（`package.json`、`package-lock.json`、`vite.config.ts`、`tsconfig.json`、`src/app/`、`src/styles/tokens*`、最小入口占位）。
- 新增 `src/web/static/app/` 产物目录规则、PHP manifest loader（建议置于 `src/web/include/`）。
- 新增开关配置 `.example` 模板；`docs/deployment.md`、`docs/development-instance.md` 构建与产物章节。
- `install.sh` 的 rsync 同步清单：**默认冻结，不纳入 B1 落地范围**。按 [AGENTS.md](../AGENTS.md) 约定，安装/卸载脚本只有用户人为指定需要更新时才修改；D2 的显式规则与 dev 演练结论保留为待指定项（见 [09 决策记录](w0-baseline/09-decision-record.md) §D2、§6）。
- 修改 `theme/header.php` / `theme/footer.php`：仅在开关命中时注入入口脚本与 CSS，不命中时输出与旧版逐字节一致。

**关键任务**
1. 落地 D1–D5：`/api/v1` 扁平文件约定、产物交付与产物目录规则、开关配置与缓存键、manifest 失败降级、API 缓存隔离（rsync 同步清单按 AGENTS.md 约定冻结，待用户人为指定）。
2. 多入口 Vite 构建（每页一个入口）、内容 hash、manifest 生成；`npm ci` 可复现，`vue-tsc`/ESLint/Stylelint/Prettier 接入 CI。
3. 开关框架：按页面读取 `frontend_v2.<page>`，支持全局默认关闭、按页面覆盖、按用户组白名单；开关只影响呈现，不参与授权判断。
4. 错误降级与遥测骨架：挂载失败记录页面入口、版本、浏览器、`request_id`，不记录源码、token、密码；上报失败不影响旧模板渲染。
5. CI 门禁：类型、lint、单测、产物体积预算、hash 产物存在性检查；产物保留至少上一个稳定版本以支持回滚。
6. 部署与回滚手册 v1：产物缺失、manifest 损坏、开关误开、CDN/缓存未刷新四类故障的处理步骤。

**交付物**：前端工程底座、lockfile、manifest loader、开关框架、CI 配置、部署/回滚手册、更新后的部署文档。

**验收标准**
- [ ] `npm ci && npm run build` 在干净环境可复现，产物含 manifest 与 hash 资源，体积预算门禁生效。
- [ ] 开关全关时，首页/题库/详情页 HTML 与基线一致（逐字节或结构化 diff），`php -l` 全部通过。
- [ ] 人为删除/损坏 manifest 时，页面仍完整渲染旧模板，控制台无未处理异常，错误被记录。
- [ ] 灰度开启一个测试页面时，共享缓存不会把新版 HTML 发给未命中用户（D3/D5 专项用例）。
- [ ] 回滚演练：关闭开关 + 切回上一版产物，全程无需数据库回滚。

**回滚**：关闭全部开关；产物回退到上一稳定版本目录；无需改数据库。

**风险**：中。改公共 head/footer 影响面大 → 必须在 dev 实例跑后台代表性页面冒烟。`install.sh` 同步清单调整与完整 rsync 演练按 AGENTS.md 约定**默认冻结**，须用户人为指定需要更新安装/卸载脚本后方可纳入（届时仍需核对 rsync `--delete` 范围）。

---

### B2 · 设计系统与公共壳组件库（W1 / Phase 1）

**目标**：产出统一设计系统与可复用组件，让后续页面批次不再各自定义样式与反馈。

**范围**：In — 设计令牌、主题、动效治理、基础/反馈/数据组件、SiteShell 组件、组件文档与测试。Out — 不接管任何线上页面、不删除旧全局脚本。

**涉及文件**：`frontend/src/components/{ui,data,feedback,motion/}`、`frontend/src/layouts/`、`frontend/src/styles/`、`frontend/src/plugins/`、组件测试与 Storybook；`theme/header.php`/`footer.php` 的挂载点（可选，默认关闭）。

**关键任务**
1. 令牌落地：`color.surface/text/brand/verdict`、`space`、`radius`、`elevation`、`font`、`motion.*`、`layout.*`、`zIndex.*`；浅/深/高对比焦点用同一语义映射，暗色不沿用 `theme/css/dark.css` 的 filter 反色写法。
2. 基础组件：Button、IconButton、Field、Select、Dialog、Drawer、Tabs、Tooltip、Toast、LiveRegion、Skeleton、Empty、Error、Pagination、DataTable。Dialog/Drawer 含焦点陷阱、Esc、焦点归还。
3. 判题语义组件：JudgeVerdictBadge、ProblemStatusIcon、SubmissionMetrics、ContestCountdown、PenaltyText（AC/WA/CE/TLE/MLE/RE/Pending 均有文字/图标，不只靠颜色）。
4. MotionProvider：`prefers-reduced-motion` + 站内偏好双重开关；只动画 `transform`/`opacity`；卸载时清理 rAF、IntersectionObserver、监听与时间线。
5. 作用域隔离：`.oj-v2` 或 CSS Modules，不用全局 `!important` 覆盖 Semantic UI；新组件不读写旧 `theme/js.php` 的全局 DOM 约定。
6. 组件文档、Storybook 示例、组件级 axe 与对比度检查、浅/深/减少动态效果视觉基线。

**交付物**：设计系统包、组件清单与文档、Storybook、组件测试与 axe 报告、视觉回归基线。

**验收标准**
- [ ] 组件只消费令牌，不硬编码判题色；业务组件不直接写十六进制语义色。
- [ ] axe 严重/致命问题为零；全键盘可操作；200% 缩放与 320px 宽度布局不破。
- [ ] 减少动态效果开启时，入场/视差/自动轮播全部禁用且功能完整。
- [ ] **后台代表性页面视觉回归通过**（D7）：确认公共壳改动未影响后台样式与全局表单 CSRF 行为。
- [ ] 会话保活 iframe 与 `theme/js.php` 的 `#csrf` 注入仍然存在（D6）。

**回滚**：本批不接管线上页面，停用组件引用即可；公共壳挂载点保持关闭。

**风险**：中。公共壳是前后台隐式耦合点 → 每次改动都跑 D7 回归。

---

### B3 · 首页首个竖切与质量门禁（W1 / Phase 1）

**目标**：首个用户可见批次，用最低风险页面验证「构建 → 灰度 → 观测 → 回滚」全链路。

**范围**：In — 首页静态内容、Hero、比赛卡/倒计时、轮播岛屿、轻入场动效、`/api/v1/session` 与 `/api/v1/home`。Out — 不改首页入口的现场比赛重定向、NOIP 排除、长期登录刷新、30 秒页面缓存语义；不新增成就/月度结算逻辑。

**涉及文件**：`src/web/index.php`、`theme/index.php`、`src/web/api/v1/session.php`、`home.php`、`frontend/src/entries/home.ts`、`frontend/src/features/home/`、`tests/e2e/`、`Lighthouse CI` 配置。

**关键任务**
1. `GET /api/v1/session`、`GET /api/v1/home` 按 B0 契约实现；首页现有「本月之星/近期比赛/轮播图探测」逻辑收回服务端 DTO，不在模板直连 SQL。
2. Hero 与 CTA 轻量错峰入场；比赛倒计时只更新文本、数字等宽避免 CLS；轮播支持键盘按钮、暂停、可读标签，减少动态效果时不自动播放。
3. 首屏保留服务端输出，Vue 只做小岛屿；无 JavaScript 时内容仍可读。
4. 接入 Playwright 主路径、axe、Lighthouse CI、旧根路径 301 与查询串透传测试、视觉回归（浅/深/移动/减少动态效果）。
5. 灰度：先内部白名单 → 小比例 → 观察 LCP/INP/CLS、错误率、回退率 → 默认启用；旧首页模板保留。

**交付物**：新版首页、`home`/`session` DTO、E2E/无障碍/性能/视觉回归报告、灰度与回滚记录、监控看板 v1。

**验收标准**
- [ ] 主方案 §10.2 预算达标（LCP ≤ 2.5s / INP ≤ 200ms / CLS ≤ 0.1），或与经批准的服务端基线偏差有整改项。
- [ ] 现场比赛重定向、NOIP 排除、长期登录刷新、30 秒缓存行为与基线一致。
- [ ] 轮播可全键盘操作、可暂停；减少动态效果下不自动播放；旧 301 用例全部通过。
- [ ] 关闭 `frontend_v2.home` 后立即回到旧首页，且无残留新版资源 404。
- [ ] 核心路径零未处理异常、零资源 404、零挂载错误。

**回滚**：关闭 `frontend_v2.home`；保留上一版产物；无需数据库回滚。

**风险**：中。首页有页面级缓存与登录态逻辑 → 灰度时验证 D3 缓存键，避免游客/登录用户串缓存。

---

### B4 · 判题状态 DTO 与轮询协议样板（W1 / Phase 1 尾 / B10 前置）

**目标**：把最脆弱的「逗号分隔文本 + 数据库整行 JSON」协议换成稳定 DTO，但**不替换任何用户可见页面**。

**范围**：In — 状态 DTO、批量端点、错误结构、权限字段、契约测试、轮询生命周期实现、只读实验组件。Out — 不动 `api/status-ajax.php` 的默认文本响应、不动 `theme/js/auto_refresh.js`、不动状态页模板与提交页。

**涉及文件**：新增 `src/web/api/v1/submission.php`、`submission-status-batch.php`；`frontend/src/features/submissions/{api,types,composables}`；契约测试与权限矩阵测试。

**关键任务**
1. 定义 `SubmissionDTO`：`solution_id`、结果代码/文案、时间、内存、分数、是否终态、编译/运行错误**可见性**、源码/CE/RE 可见性、比赛上下文；只暴露页面所需最小字段，不返回 solution 整行。
2. 批量状态端点：按 `solution_id` 列表返回，支持权限过滤；`$OJ_PUBLIC_STATUS`、提交所有者、source_browser、NOIP 限制在服务端复用现有判断。
3. 轮询实现：约 1 秒起步、指数退避封顶、终态立即停止、页面隐藏暂停、重新可见校准一次、失败有上限退避 + 抖动、AbortController 取消、卸载清理。
4. 统一错误结构与状态码；契约测试覆盖 DTO 字段、枚举、分页、权限拒绝、CSRF 失败与旧端点兼容。
5. 只读实验组件（如状态徽章）在 dev 实例验证 DTO 消费，不接入线上页面。

**交付物**：状态 DTO 与 OpenAPI 定稿、批量端点、TypeScript 类型、轮询 composable、契约与权限测试报告。

**验收标准**
- [ ] DTO 不含 solution 数据库整行中未声明的字段；权限矩阵逐角色通过，无越权字段泄露。
- [ ] 旧 `api/status-ajax.php` 默认文本协议与 `?t=json` 行为完全不变，旧状态页回归通过。
- [ ] 轮询在终态、隐藏页、卸载、网络失败四种情况下无泄漏请求；压测确认请求量未放大。
- [ ] 契约测试在 CI 中运行，DTO 与 TS 类型一致性有自动校验。

**回滚**：新端点独立新增，停用调用方即可；旧协议保持可用。

**风险**：中。安全敏感 → 权限字段必须由服务端判定，前端不得自行推断可见性。

---

### B5 · 题目列表（W2 / Phase 2）

**目标**：把「后端拼好 HTML 行」改为字段 DTO + 前端表格，作为第一个完整的数据型页面。

**范围**：In — 列表 DTO、筛选、分页、URL 同步、表格/移动卡片、AC 状态、标签、空/错/加载态。Out — 不改搜索/分页的服务端语义，不做全局前端排序，不改比赛题目隐藏规则。

**涉及文件**：`pages/problem/problemset.php`、`theme/problem/problemset.php`、新增 `api/v1/problems.php`、`frontend/src/features/problems/`、`frontend/src/entries/problem-list.ts`。

**关键任务**
1. 列表 DTO：题号、标题、标签、通过/提交、通过率、当前用户 AC/尝试状态、比赛上下文；不再返回拼好的行 HTML；`?ajax` 分支保留给旧模板。
2. ProblemFilterBar：题号/标题/来源/标签显隐，筛选与分页写入 URL，返回时恢复筛选与滚动位置。
3. ProblemTable + Pagination：高密度桌面表格、移动端摘要卡片；通过率同时有文本和条形图；服务端排序/分页，不在前端假造全局排序。
4. 反馈：筛选后保留旧数据 + 顶部更新线、首载结构骨架、请求可取消、迟到响应忽略、空结果给出清除筛选入口。
5. 保留题号直达、来源筛选、用户 AC/尝试状态、比赛隐藏题、现有分页 URL 与 tablesorter 的等价行为（或经评审替换）。

**交付物**：新版题目列表、problems 列表 DTO、筛选/分页/表格组件、响应式与回归报告。

**验收标准**
- [ ] 筛选、分页、深链、前进后退、刷新、滚动恢复与比赛上下文不回归。
- [ ] 搜索/分页/隐藏题规则的服务端行为与基线一致；权限矩阵通过。
- [ ] XSS 回归（标题、标签、来源字段）通过；移动端 320px 可用。
- [ ] `frontend_v2.problem_list` 关闭后旧列表与 `?ajax` 行为完全不变。

**回滚**：关闭 `frontend_v2.problem_list`；旧模板与旧分支保留。

**风险**：中。视图数组含 HTML 的历史包袱 → 逐字段核对后再删旧拼装逻辑。

---

### B6 · 题目详情与内容渲染链（W2 / Phase 2）

**目标**：统一题面渲染生命周期，同时保留消毒、公式、PDF 与权限语义。

**范围**：In — 题目 DTO、MarkdownContent、MathJax/代码高亮/复制、PDF 懒加载、样例块、sticky 信息栏、章节目录。Out — 管理内联编辑保持旧路径或独立受控岛屿（不并入普通读题组件）；不改反作弊相关行为；不改 `<base href="/">` 下题面相对资源表现。

**涉及文件**：`pages/problem/problem.php`、`theme/problem/problem.php`、新增 `api/v1/problem.php`、`frontend/src/features/problems/ProblemStatement*`、`frontend/src/lib/{markdown,mathjax,highlight}`。

**关键任务**
1. 统一 `MarkdownContent`：纯文本源码 → marked/markdown-it → DOMPurify 消毒 → MathJax → 表格/代码增强；**禁止**把服务端返回内容直接 `v-html`/`innerHTML`（尤其 RE/CE 文本）。
2. PDF 题面：保留服务端权限校验、`Content-Type`、内联输出与相对资源路径行为，改为懒加载 iframe + 可读标题。
3. 标题区：题号、标题、时限/内存、判题类型、提交/通过、比赛上下文；桌面 sticky 操作栏，窄屏纵向排列。
4. 样例常驻复制按钮与成功反馈；复制失败提供可选中文本；章节目录与阅读进度不改变锚点行为。
5. 详情 ↔ 提交工作区切换时保留题目上下文、比赛参数与滚动恢复（为 B9 铺路）。

**交付物**：新版题目详情、problem DTO、内容渲染适配器、复制/样例/目录组件、XSS 与公式样本库、视觉回归报告。

**验收标准**
- [ ] 恶意 Markdown/BBCode 样本、公式快照、代码高亮、题面相对图片、PDF 权限与懒加载全部通过。
- [ ] 私有题、比赛题权限、NOIP 统计隐藏、管理员内联编辑行为与基线一致。
- [ ] MathJax 渲染前后预留空间，无明显 CLS；正文不做逐段滚动动画。
- [ ] `frontend_v2.problem` 关闭后旧详情页（含 `api/problem-ajax.php?pid=` 创建者信息加载）完全不变。

**回滚**：关闭 `frontend_v2.problem`；PDF 与题面仍由旧模板渲染。

**风险**：中高。内容渲染是 XSS 主战场 → 样本库进 CI；任何消毒链调整需单独安全评审。

---

### B7 · 榜单（ACM / OI 展示层）（W3 / Phase 3）

**目标**：统一榜单展示与刷新体验，**不改动任何排名算法**。

**范围**：In — 榜单 DTO、ACM/OI 各自展示适配器、sticky 表头、用户定位、导出、封榜语义、静默更新、大榜单性能。Out — 不合并 ACM 罚时与 OI 得分模型，不改 `contest_rank_lib.php` 计算，不在比赛进行中无预案切换。

**涉及文件**：`pages/contest/contestrank.php`、`contestrank-oi.php`、`theme/contest/contestrank*.php`、新增 `api/v1/contest-rank.php`、`frontend/src/features/contests/RankMatrix*`。

**关键任务**
1. `GET /api/v1/contest-rank.php?cid=&mode=acm|oi`：分别消费现有两套计算结果，DTO 字段按赛制区分，不造通用模型。
2. 共用展示壳：顶部比赛标题/赛制/倒计时/封榜状态/刷新时间/导出/显示控制；sticky 表头与关键列、横向滚动阴影、当前登录者高亮、用户定位。
3. 单元格同时呈现 +/-、尝试次数、时间、一血标记；颜色只作辅助并提供图例。
4. 刷新采用「静默更新 + 最后更新于」，不每几秒全表闪烁；排名变化用 FLIP 或短高亮；封榜期间不做暗示真实排名变化的动画。
5. 保留 Excel 导出、缺席列表、隐藏/显示行；达到阈值后才启用行虚拟化，并验证键盘、复制、导出不受影响。

**交付物**：新版 ACM/OI 榜单、榜单 DTO、展示适配器、大榜单性能报告、导出对比报告。

**验收标准**
- [ ] ACM 解题数/20 分钟罚时/CE 罚时、OI 通过率/解题数/时间排序与旧版逐行对比一致；首杀、错误次数、颜色深浅语义不变。
- [ ] 导出文件内容与旧版一致；封榜、隐藏行、缺席列表行为不变。
- [ ] 大榜单在低端设备无长任务卡顿；横向滚动不使用高成本滤镜/阴影动画。
- [ ] `frontend_v2.rank` 关闭后两套旧榜单完全不变；切换不在比赛进行中进行。

**回滚**：关闭 `frontend_v2.rank`（acm/oi 可分别关闭）；旧模板保留。

**风险**：高。比赛期间敏感 → 灰度窗口避开进行中比赛，先已结束比赛验证。

---

### B8 · 用户中心（W3 / Phase 3）

**目标**：统一用户资料与统计展示，把模板内的 SQL 与副作用收回服务端。

**范围**：In — 用户 DTO、身份摘要、提交日历、比赛记录、近期提交、设置表单、管理员日志权限块。Out — 不新增画像/推荐/成就；不改变「读取资料时更新 users.solved/submit」的业务语义，只迁移其执行位置。

**涉及文件**：`pages/user/userinfo.php`、`theme/user/userinfo.php`、`pages/auth/modifypage.php`、`api/modify.php`、新增 `api/v1/user.php`、`frontend/src/features/users/`。

**关键任务**
1. 用户 DTO：公开字段、统计、比赛记录、近期提交；管理员近期登录日志独立权限区块，不进入普通用户响应或组件包。
2. 提交日历：ECharts 进入视口后再加载，resize 节流、卸载销毁；提供文本汇总与可查看数据表。
3. 资料/安全设置独立表单模块；沿用现有校验与会话机制，补齐 `check_post_key.php`（当前 `api/modify.php` 中该引用被注释，需单独评审后启用，不在本批静默改变安全行为）。
4. 模板直连 SQL 与读资料更新统计的副作用迁回服务端入口。
5. 移动端按「摘要—统计—记录—设置」纵向排列。

**交付物**：新版用户中心、user DTO、图表适配器、设置表单、权限与越权回归报告。

**验收标准**
- [ ] 本人/他人/管理员可见字段与基线一致；管理员登录日志无越权。
- [ ] 提交日历降级可用（无图表时有文本摘要），移动端布局通过。
- [ ] 资料修改后的 `solved`/`submit` 统计语义与基线一致；旧地址重定向通过。
- [ ] `frontend_v2.user` 关闭后旧用户中心完全不变。

**回滚**：关闭 `frontend_v2.user`。

**风险**：中。`check_post_key` 启用属于安全行为变更 → 单列评审项，不与视觉改版捆绑。

---

### B9 · 提交工作区（编辑与本地能力）（W4 / Phase 4 前半）

**目标**：先替换「编辑体验」，**正式提交通道仍走旧流程**，把最高风险拆成两批。

**范围**：In — ACE 异步适配器、语言/主题/字号、模板恢复、版本化草稿、防抖自动保存、测试运行、SQLite WASM、格式化/缩进检查、文件上传、分栏与窄屏标签页。Out — 不接管 `POST /api/v1/submissions`、不改 `api/submit.php`、不动正式提交的 CSRF/验证码/冷却逻辑、不迁移会话保活。

**涉及文件**：`theme/submission/submitpage.php`（该模板**不引用公共 footer**，需单独处理资源加载与 body 闭合）、`frontend/src/features/submissions/workspace/`、`frontend/src/lib/ace`。

**关键任务**
1. `CodeEditorAdapter` 异步封装 ACE 1.3.3，业务只用 getValue/setValue/setLanguage/setTheme/annotate；不原地修改 `ace/` 目录。
2. 版本化草稿：按「用户 + 题目 + 比赛」命名空间；识别旧键（用户 ID + 完整 URL）并做一次性迁移/恢复提示，提供「清除草稿」；退出登录/切换账号清理内存私有缓存。
3. 自动保存改防抖，显示「已保存/保存失败」；恢复草稿可预期且可撤销。
4. 测试运行、SQL WASM 本地运行、代码格式化、缩进检查、CE 行号标记、文件上传按开关逐项接入；重资源全部动态 import。
5. 桌面可调整分栏、窄屏「题面 / 代码 / 结果」标签页；与 B6 共享题目上下文与滚动恢复。
6. 正式提交按钮继续指向旧表单/旧端点，保证行为完全等价；本批灰度仅限 dev 实例与个人测试账号。

**交付物**：新版提交工作区、ACE 适配器、草稿迁移实现、编辑器能力矩阵对照表、灰度记录。

**验收标准**
- [ ] ACE 语言模式、主题切换、模板恢复、自动补全、格式化、缩进警告与旧版逐项对照无遗漏。
- [ ] 旧草稿不会「看似丢失」；草稿按账号/比赛隔离，退出登录不残留。
- [ ] 正式提交（含 CSRF、验证码、冷却、文件上传、语言掩码）行为与基线一致，零重复提交。
- [ ] 特殊能力（SQL WASM、文件答案、编码提交）默认关闭、可逐项开启；页面无新版脚本时旧提交流程仍完整。
- [ ] `frontend_v2.workspace` 关闭后旧提交页（含 956 行内联脚本）完全不变。

**回滚**：关闭 `frontend_v2.workspace`；草稿数据保留但不可用，需明确的兼容提示。

**风险**：高。提交页耦合最重 → 本批不碰写请求；G3 门禁签认后才开工。

---

### B10 · 正式提交、判题状态与会话安全（W4 / Phase 4 后半，最高风险）

**目标**：接管写请求与判题链路，完成一次性 CSRF token、会话保活与轮询的正式迁移。

**范围**：In — `POST /api/v1/submissions`、判题状态机、JudgeProgress、状态列表、CE/RE 详情、批量轮询、会话保活适配器、CSRF 获取/刷新。Out — 不在比赛进行中无预案切换；不默认开启任何特殊分支；不改判题核心与结果编号含义。

**涉及文件**：`api/submit.php`（保留给旧页）、新增 `api/v1/submit.php`、`api/v1/submissions.php`；`pages/submission/status.php`、`theme/submission/status.php`、`theme/contest/conteststatus.php`、`theme/submission/{ceinfo,reinfo}.php`、`theme/js/auto_refresh.js`（保留给旧页）、`theme/footer.php`、`frontend/src/features/submissions/`。

**关键任务**
1. 提交端点统一 HTTP 状态与错误结构：参数错误、CSRF 失败、验证码失败、冷却、无权限、成功 + `solution_id`；防重复提交与冷却倒计时；旧文本协议（`insert_id` / `-1`）继续供旧页使用。
2. 判题状态机：已提交 → 排队 → 编译 → 运行 → 终态时间线；当前阶段轻脉冲，`aria-live` 只播报重要阶段与终态，不播报每次轮询。
3. 状态列表：普通/比赛模板合并展示层但保留各自权限；表格只更新变化行，新提交插入短高亮；批量轮询只刷可见未终态记录；明确「仅显示最新 10000 条」提示。
4. CE/RE/WA/diff 详情：等宽、可复制的**安全文本**；沿用 marked + DOMPurify 消毒，不把判题文本直接注入 DOM；编译错误在用户主动操作后定位编辑器行。
5. 会话保活适配器：替换 footer 隐藏 iframe，具备 401/403、停用账号、网络失败、页面可见性处理；不得因移除 iframe 导致登录态提前失效。
6. 一次性 CSRF token：显式同源 credentials、token 获取、消费失败重取流程；token 不当常量复用，不入 localStorage/日志。
7. 特殊分支逐项开关：SQL WASM、编码提交、文件答案、OI 赛末倒计时、相似度筛选、人工判题入口；管理员代码不进入普通用户包。
8. 灰度：dev 实例 → 少量题目/比赛 → 观察提交成功率、终态延迟、轮询请求量、错误率 → 扩量；全程保留快速回滚。

**交付物**：新版提交与状态链路、submit/submissions DTO、状态机与批量轮询实现、会话保活与 CSRF 适配器、权限/安全/压测报告、回滚预案。

**验收标准**
- [ ] 零重复提交、零草稿串号；终态正确；提交记录不因回滚丢失。
- [ ] 权限矩阵（游客、所有者、source_browser、管理员、比赛创建者、封榜、NOIP、`$OJ_PUBLIC_STATUS` 关闭）全部通过。
- [ ] CSRF 一次性 token 的重取、验证码失败恢复、冷却、会话过期与保活、账号停用退出专项测试通过。
- [ ] 轮询量受控：无隐藏页高频请求、无卸载后更新、终态立即停止；压测无服务端放大。
- [ ] XSS（CE/RE 富文本）、越权访问源码/编译详情专项回归通过。
- [ ] 关闭全部 W4 开关后，旧提交页、旧状态页、`auto_refresh.js` 与 `status-ajax.php` 链路完全不变。

**回滚**：逐开关关闭；回滚前确认草稿、进行中的判题轮询与浏览器缓存行为；服务端提交记录不回滚。

**风险**：极高。必须 G3 签认、避开进行中比赛、先在 dev 实例完成端到端判题验证（需先建题 + 传数据）。

---

### B11 · 旧代码退场、文档与移交（W5 / Phase 5）

**目标**：在确认零引用后收敛代码与文档，明确旧模板去留，完成维护移交。

**范围**：In — 引用核查与清理、API adapter 收敛、文档更新、监控与责任移交。Out — 不删除仍被后台或旧路径依赖的文件；不改动判题核心。

**涉及文件**：`theme/css.php`、`theme/js.php`、`theme/footer.php`、旧内联脚本、`src/web/frontend/`、`README.md`、`docs/technology-architecture.md`、`docs/web-php-files.md`、`docs/frontend-deps.md`、`docs/deployment.md`。

**关键任务**
1. 引用核查：前台 Semantic UI/jQuery、旧内联脚本、`#csrf` 全局注入、跑马灯读取、表格 hover 绑定、后台 AJAX 编辑函数逐一确认零引用；**先跑 D7 后台回归**再删除。
2. 明确旧模板保留/删除决策并写入文档；删除时保留至少一个可回滚版本。
3. 收敛 `/api/v1` 适配层与旧端点清单；更新依赖文档（第三方目录不原地覆盖的规则延续到 npm 依赖）。
4. 更新 README、技术架构、Web 文件说明、前端依赖、部署文档，补充构建产物与 npm 依赖的安全维护规则。
5. 移交监控（错误率、Web Vitals、API 延迟/失败率、轮询量、终态延迟）、开关台账、回滚手册与维护责任人。

**交付物**：引用核查报告、旧模板处置决策、更新后的文档集、监控与维护移交清单、最终验收报告。

**验收标准**
- [ ] 引用核查有可复现的检索证据；后台代表性页面视觉与功能回归通过。
- [ ] 混合期总资源显著下降；构建产物与部署职责清晰，CI 可从 lockfile 重现构建。
- [ ] 文档与目录结构一致；无真实配置、用户数据、上传文件、备份被提交。
- [ ] 任一页面仍可立即回退旧版；回滚演练成功且无私有数据丢失。

**回滚**：恢复被删文件与开关配置；产物回退上一稳定版本。

**风险**：中。`theme/js.php` 是前后台隐式耦合点 → 删除前必须确认后台不再依赖其全局表单/跑马灯行为。

---

## 6. 统一推进步骤与 Definition of Done

每个批次（含可并行批次）都按同一节奏推进，不允许跳步：

```text
用例冻结 → 契约/组件评审 → 实现 → 自动测试 → dev 实例验证
→ 内部灰度 → 指标对比 → 小范围开放 → 稳定观察 → 默认启用
→ 保留回退 → 台账归档 → 进入下一批次
```

**每批次 DoD（通用，逐项勾选）**
- [ ] 本批次验收清单全部通过，门禁项有书面/数据证据。
- [ ] 修改过的 PHP 文件全部通过 `php -l`；`vue-tsc`、lint、单测、组件测试、契约测试通过。
- [ ] Playwright 主路径 + 旧根路径 301 + 权限矩阵回归通过；axe 严重/致命问题为零。
- [ ] 视觉回归覆盖浅色/深色、桌面/移动、长内容、减少动态效果；后台代表性页面回归通过（D7）。
- [ ] 性能预算与资源预算达标；无隐藏页轮询、无卸载后请求/定时器泄漏。
- [ ] XSS、CSRF、越权、比赛封榜、源码访问专项回归通过（涉及内容或写请求的批次）。
- [ ] 灰度开关、监控指标、错误上报与 `request_id` 可用；日志不含源码/token/密码。
- [ ] 回滚演练通过：关闭开关即回旧模板，数据库与判题记录不受影响。
- [ ] 交付物归档、台账更新、文档同步（涉及目录/部署/依赖变化时）。

## 7. 追踪矩阵

### 7.1 主方案 §15 交付物 → 批次

| 交付物 | 产出批次 |
|---|---|
| 现状清单、原型、视觉/动效规范、组件清单与文档 | B0、B2 |
| 工程底座、lockfile、manifest loader、开关、错误降级 | B1 |
| `/api/v1` OpenAPI、DTO/TS 类型、错误码、适配层 | B0（草案）、B4（定稿）、B5–B10（逐资源） |
| 设计系统组件、领域组件、六类页面模块 | B2、B3、B5–B10 |
| ACE/Markdown/MathJax/ECharts 适配器与按需加载 | B6、B8、B9 |
| 状态管理、URL 同步、草稿隔离、批量轮询 | B4、B5、B9、B10 |
| 单元/组件/契约/E2E/权限/视觉/无障碍/性能测试及报告 | B1（框架）、全批次 |
| 基线与验收对比、安全回归、上线/灰度/监控/回滚手册 | B0、B1、B3、B10、B11 |
| 更新后的 README、架构、Web 文件、前端依赖、部署文档 | B1、B11 |

### 7.2 主方案 §16 验收标准 → 批次

| 验收主题 | 首次验收 | 全量复验 |
|---|---|---|
| 功能与兼容（P0/P1、权限、URL/301、深链、会话、320px） | B3 | B10、B11 |
| 视觉与动效（令牌、浅深、密度、反馈、减少动态效果） | B2、B3 | B11 |
| 性能（LCP/INP/CLS、重资源按需、预算、无泄漏） | B3 | B7、B10、B11 |
| 可访问性（axe、全键盘、焦点、对比度、播报、等价文本） | B2、B3 | B11 |
| 安全与工程（php -l、XSS/CSRF/越权、锁文件、CI、回滚） | B1 | B6、B10、B11 |

### 7.3 主方案 §14 高风险项 → 批次缓解

| 风险 | 主要缓解批次 |
|---|---|
| 模板与内联 JS 耦合、全局 CSS 冲突、深链变化 | B1、B9、B11 |
| JSON 化改变权限/比赛语义、Markdown/MathJax 回归 | B4、B6、B10 |
| 提交页一次改写过大、新轮询放大压力、草稿串号 | B9、B10 |
| 大榜单卡顿、构建链路未进部署、需求扩张 | B7、B1、全批次门禁 |

## 8. 执行台账模板

后续每完成一个批次，在下表追加一行（建议同步维护为独立看板文件）：

| 批次 | 状态 | 开关 | 上线日期 | 门禁/评审人 | 关键指标对比 | 回滚演练 | 备注 |
|---|---|---|---|---|---|---|---|
| B0 | 已归档 | — | 2026-11-20 | 项目所有者（用户）授权代理评审，签认记录见 `docs/w0-baseline/11-review-signoff.md` | HTTP 层基线 2 轮 × 25 项全部可重复（6 项为缓存标记确定性差异）；首屏 983 KiB；Web Vitals 与真实数据规模待补 | 预演 v1 只读自检通过，B1 开工前复跑通过 | 资产已交付并签认；D2 修订采纳（脚本类第 1/4 项按 AGENTS.md 冻结）；P7 顺延 B3；V4/V5 权限受阻，带条件签认为 B3 前置整改；安装/卸载脚本默认冻结 |
| B1 | 已归档 | 框架级（默认全关） | —（无用户可见变化） | G1（签认人：项目所有者，**2026-11-21 书面签认通过**） | 黑盒 26 PASS / 0 FAIL；PHP 单测 10 场景 / 37 断言；前端全门禁 7 项；干净环境 `npm ci`+`build` 逐字节一致；3 页 HTML 与 `pre-b1-html` 基线零差异；新增资源 raw 2,513 B（预算 98 KiB 内） | S1/S2/S3/S6/S7 PASS、S4 设计验证 PASS、S5 按 AGENTS.md 冻结跳过（L4）；[手册 v2](w0-baseline/10-rollback-drill.md) | 2026-11-20 开工并完成实现与自验；D1–D8 已签认；安装/卸载脚本零改动；**G1 已于 2026-11-21 签认，W1 解锁**（[签认记录](w0-baseline/11-review-signoff.md) §8） |
| B2 | 已归档 | 无（仅组件） | — | —（无独立门禁） | 前端全门禁通过、单测 **69 PASS**；组件级 axe **23/23 PASS**（serious/critical 全 0）；视觉基线 37 张 `--check` 差异 0；Storybook 23 story / 7 docs；产物 raw 90,142 B / gzip 30,840 B 在预算内 | 停用组件引用即可；S4 真实两版切换 20 PASS | 2026-11-21 开工并收尾；**L10 已补齐**（22 组件 + `COMPONENT_MANIFEST` + `COMPONENTS.md` + Storybook + 组件级 axe + 浅深/桌面移动/reduce 视觉回归基线 + [15 依赖评审](w0-baseline/15-b2-dependency-review.md)）；§5 B2 交付物差距已消除，见 [w0 基线资产 §7](w0-baseline/README.md) |
| B3 | 已归档 | `frontend_v2.home`（默认关） | — | G2（B3 → W2，指标门禁）**已放行（分支 2，12:14 书面签认）** | 黑盒 56 PASS / 0 FAIL（含 T7 产物内容校验）；B3 契约 44 PASS；Web Vitals 真测 10/10 版本断言 MATCH，gray LCP p75 **7592 ms** / INP **16 ms** / CLS **0.036**，P0 缺陷 0；监控看板 v1 与告警规则 3/3 演练 PASS，`A-LCP` 真实触发 | 关闭 `frontend_v2.home` 立即回旧首页；S4 真实切换复跑 20 PASS | 2026-11-21 收尾；**G2 可代码闭环部分已交付**（[13 监控规格](w0-baseline/13-monitoring-dashboard.md) / 遥测链路 / 看板 / 告警 / [14 判定书](w0-baseline/14-g2-metrics.md)）；**LCP 绝对预算仍 FAIL**，根因经归因诊断为遗留公共壳 `semantic.min.css` 629 KiB 渲染阻塞 + `slide0.jpg` 310 KiB 轮播背景，登记 **L11** 独立治理、复核顺延 B11；第二轮判定口径补正（[14 §2.1](w0-baseline/14-g2-metrics.md)）与 [16 整改项](w0-baseline/16-l11-remediation.md) 实测证明分支 1 绝对预算在 混合期物理不可达。**2026-11-21 12:14 项目所有者书面签认「采用分支 2」**（[11 §9](w0-baseline/11-review-signoff.md) / [16 §6.1](w0-baseline/16-l11-remediation.md)）：OR 分支 2 达成 ⇒ **G2 有条件放行、W2（B5/B6）解锁可开工**；绝对 LCP 仍 FAIL 且阈值未改、`A-LCP` 保持启用，V5/生产观测/真实灰度窗口/V4/P7 转为生产放量与 W5 终验独立前置（不免除、不伪造），**生产全量灰度未放行** |
| B4 | 已归档 | 无 | — | —（B10 前置契约） | B4 契约与权限矩阵 64 PASS / 0 FAIL；OpenAPI 状态 DTO 已定稿回填 | 停用调用方即可；新端点独立新增 | 2026-11-21 与 B2 并行开工并收尾；判题状态 DTO 与轮询样板，旧 `status-ajax.php` 默认协议零改动；真实数据规模压测待 V5 造数 |
| B5 | 已归档 | `frontend_v2.problemset`（默认关） | —（未放量） | —（G2 分支 2 签认已解锁 W2，无独立门禁） | B5 契约 **57 PASS / 0 FAIL**；W2 黑盒 **62 PASS / 0 FAIL**；Chromium **14/14 PASS**（320px `scrollWidth=320` / `goBack` 滚动恢复 / `show_tag` / XSS / 零 `innerHTML`）；全端产物 raw **91,978 B ≤ 100,352 B** | 关闭开关立即回旧列表；T6 三次复测零注入 + 3 页回基线 | 2026-11-21 落地与收口；`problem_list_dto.php` / `api/v1/problems.php` / `problemset_v2.php` / `problemset.ts`；server-first 首屏、原生 DOM 渐进增强（`AbortController` / 迟到忽略 / `replaceState`+`pushState` 滚动恢复 / `syncForm` / `show_tag`）、零 `innerHTML`；**dev 空题库（V5 受阻），真实 DB 数据行回归顺延 W5** |
| B6 | 已归档 | `frontend_v2.problem`（默认关） | —（未放量） | —（同上） | B6 契约 **67 PASS / 0 FAIL**；Chromium **14/14 PASS**（无 JS 去标签 / `marked`→`DOMPurify`→`DOMParser`→`DocumentFragment` / XSS / 相对图片 / `SyntaxHighlighter` / PDF 懒加载 / 320px / B9 上下文 / MathJax `CLS=0.0000`） | 关闭开关立即回旧详情页；T6 PDF URL 两种开关下均不误输出 v2 模板 | 2026-11-21 落地与收口；`problem_dto.php` / `api/v1/problem.php` / `problem_v2.php` / `problem.ts`；补齐比赛模式 fail-closed、子网/`privilege` `c{cid}`/限时赛只读到期、`can_view_source` 全局记录与 `$PID[$pid]` 链接；**dev 无真实题目，真实 DB 权限矩阵、真实题面公式快照与真实 PDF HTTP 权限顺延 W5** |
| … | … | … | … | … | … | … | … |

状态取值：`未开始 / 进行中 / 待门禁签认 / 内部灰度 / 小范围 / 默认启用 / 已回滚 / 已归档`。

**B1 验收回填（2026-11-20）**：实现与自验已完成，证据归档在 `docs/w0-baseline/baseline-data/`——黑盒验收 [`2026-11-20-b1-verification.txt`](w0-baseline/baseline-data/2026-11-20-b1-verification.txt)（26 PASS / 0 FAIL）、PHP 单测 [`2026-11-20-b1-php-tests.txt`](w0-baseline/baseline-data/2026-11-20-b1-php-tests.txt)（10 场景 / 37 断言）、构建可复现 [`2026-11-20-b1-reproducible-build.txt`](w0-baseline/baseline-data/2026-11-20-b1-reproducible-build.txt)、回滚演练 [10-rollback-drill.md v2](w0-baseline/10-rollback-drill.md)。G1 三项自验均 PASS（第 3 项带 S5 冻结遗留 L4），**最终签认待项目所有者**；签认前不启动 B2/B3。安装/卸载脚本按 AGENTS.md 默认冻结，本次未修改（工作区 `install.sh` 存在早于冻结规则的历史未提交改动，非 B1 引入，详见 B1 工作报告）。

> **2026-11-21 G1 签认回填**：项目所有者于 08:08 下达「开始落实 W1 阶段」并明确选择「确认签认并落盘补签」+「全量 W1（含 B3）」。G1 硬门禁**书面签认通过**，B1 状态由「待门禁签认」转「已归档」，W1（B2/B3/B4）解除开工禁令；L4/S5、L8 遗留随签认确认接受，安装/卸载脚本继续零改动。签认依据与附带条件见 [11 · 评审签认记录](w0-baseline/11-review-signoff.md) §8。

> B0（2026-11-20）已产出 [W0/B0 基线冻结与回归资产](w0-baseline/README.md)：现状清单、47 条 301 清单、权限矩阵、可复测基线脚本与实测数据、69 条回归用例、`/api/v1` OpenAPI 草案、设计令牌/动效/原型规格、D1–D8 书面结论、回滚演练手册 v1。**已于 2026-11-20 21:24 完成评审签认并归档**（见 [11 · B0 评审签认记录](w0-baseline/11-review-signoff.md)）：D1–D8 全部签认（D2 修订采纳、D3 的 P7 顺延 B3、D8 带条件），本批复测 2 轮 × 25 项全部可重复。V4（dev 未加载 301 兼容层）、V5（dev 无题目数据）因当前环境对 `/etc`、dev 数据目录与 MySQL 均无写/连接权限而无法完成，经**带条件签认**列为 B3 前置整改，不阻塞 B1 的 G1 门禁；B1 已于同日开工。另：安装/卸载脚本（`deploy.sh`/`install.sh`/`uninstall.sh`/`uninstall-full.sh`）自 2026-11-20 起按 AGENTS.md 默认冻结，计划中所有相关条目均降级为「待用户人为指定」。

> **2026-11-21 W1 收尾回填**：上个会话在实现完成后中断，本轮补齐未完成项并归档，B2/B3/B4 状态由「进行中」转「已归档」。实测证据（均见 [`w0-baseline/baseline-data/`](w0-baseline/README.md) §1）：[`2026-11-21-w1-verification.txt`](w0-baseline/baseline-data/2026-11-21-w1-verification.txt) 黑盒 **56 PASS / 0 FAIL**（T7 新增「注入产物内容有效性」）、[`2026-11-21-w1-php-contracts.txt`](w0-baseline/baseline-data/2026-11-21-w1-php-contracts.txt) PHP 语法 13 文件 + B3 44 / B4 64 契约单测、[`2026-11-21-w1-frontend-gates.txt`](w0-baseline/baseline-data/2026-11-21-w1-frontend-gates.txt) 前端全门禁 + 单测 51 + 两次 build 复现 + 体积预算、[`2026-11-21-w1-s4-rollback-drill.txt`](w0-baseline/baseline-data/2026-11-21-w1-s4-rollback-drill.txt) S4 真实两版产物切换 **20 PASS / 0 FAIL**。
>
> 本轮修复的关键问题：① `format:check` 7 文件格式失败，经 `npm run format` 归一后全门禁复跑全绿；② **`static/app/` 此前仍是 B1 占位产物（home JS 仅 1 B），W1 岛屿源码从未构建进产物**——已 `npm run build` 产出新 hash（`home-D9KjCSTq.js` 67,483 B / gzip 26.7 KiB），两次构建逐字节一致，新增资源 raw 78,883 B 在 98 KiB 预算内；③ `verify-w1.py` 补 T7 防止「占位产物混入却全 PASS」；④ CI 工作流纳入 W1 的 PHP 文件与 B3/B4 契约单测；⑤ 同步 `deployment.md` / `technology-architecture.md` / `web-php-files.md` / `README.md` / `frontend/README.md`。
>
> **L8 已闭环**（[10 · 回滚手册](w0-baseline/10-rollback-drill.md) §4/§7）；**新增遗留 L10**（B2 完整组件库 / Storybook / 组件级 axe / 视觉回归基线与 §5 B2 交付物有差距，且无书面裁剪决定，须 W2 前评审）与 **G2 未达标**（Web Vitals / 真实灰度指标 / 监控告警依赖 V5 造数或独立灰度窗口）。**G2 未过，W2（B5/B6）不得开工**；安装/卸载脚本继续零改动（L4/S5）。

> **2026-11-21 L10 / G2 专项回填**：项目所有者下达「补齐 L10，修复 G2」，本轮按 [14 · G2 指标实测与门禁判定](w0-baseline/14-g2-metrics.md) 收口。
>
> ① **L10 已补齐并闭环**：22 组件 + `COMPONENT_MANIFEST` 单一事实源 + [`src/web/frontend/COMPONENTS.md`](../src/web/frontend/COMPONENTS.md)、Storybook 8.6.19（23 story / 7 docs）、组件行为测试 13 项（前端单测合计 69 PASS）、组件级 axe [`2026-11-21-w1-component-axe.txt`](w0-baseline/baseline-data/2026-11-21-w1-component-axe.txt) 23/23 PASS、[视觉基线 37 张](w0-baseline/visual-baseline/) 与 `visual:check` 差异 0、[15 依赖评审](w0-baseline/15-b2-dependency-review.md)。§5 B2 交付物差距消除，**不再需要「书面裁剪」决定**。
>
> ② **G2 由「无能力」收敛为「有数据、有告警、仍缺生产窗口」**：新增 [13 监控看板 v1 规格](w0-baseline/13-monitoring-dashboard.md)（此前全库无指标项 / 阈值 / 通道定义）、前端 `telemetry.ts` 与 `/api/v1/telemetry.php`、`monitor-dashboard.py` + `dashboard/{index.html,alerts.json}`、`measure-web-vitals.mjs` / `diagnose-lcp.mjs`；CI 扩展 Storybook / axe / 视觉资产完整性 / telemetry PHP / 告警演练。真实遥测 19 事件 → `A-LCP` critical 真实触发，`--selftest` 3/3 PASS。
>
> ③ **门禁结论不变：G2 仍未达标**。Slow 4G + CPU 4× 下 LCP p75 legacy 8424 ms / gray 7592 ms，均超 2500 ms；INP / CLS 达标，无 P0 缺陷。归因诊断证明 LCP 由遗留公共壳资源主导（[`2026-11-21-w1-lcp-diagnosis.json`](w0-baseline/baseline-data/2026-11-21-w1-lcp-diagnosis.json)），按 03 §8「不得通过延迟前端指标定义掩盖」登记 **L11** 独立治理，不并入 B2/B3 验收。V5 造数、生产只读观测、真实灰度窗口（错误率 / 回退率）、L11 治理或项目所有者书面调整口径，均为放行前置；**未经书面签认不得自行放宽，W2 继续冻结**。
>
> ④ **本轮修复三处会造成假 PASS 的验收缺陷**：沙箱删除守卫导致 `unlink()` 终止进程并留脏配置、PHP opcache 秒级 mtime 导致灰度采样混入旧版页面、`rollback-s4-drill.py` 硬编码 W1 hash 在新构建后失效；详见 [14 §6](w0-baseline/14-g2-metrics.md)。新产物 `home-Chpi3IpT.js` 下 `verify-w1.py` 56 PASS / `rollback-s4-drill.py` 20 PASS / 全门禁全绿。安装/卸载脚本继续零改动。

> **2026-11-21「继续 G2」第二轮回填**：本轮不新增运行时功能，完成四件事：
>
> ① **补正判定口径**（[14 §2.1](w0-baseline/14-g2-metrics.md)）：复核冻结文档后确认，上一版判定遗漏了 §5 B3 验收标准的 **OR 分支**「或与经批准的服务端基线偏差有整改项」与主方案 §12.2「比较新旧版本」的相对判定口径。补正**不修改任何冻结阈值、不把 G2 改判为通过**，只把阻塞性质从「绝对预算无解」收敛为「待分支 2 书面批准 + 待生产灰度窗口」。
>
> ② **交付 [16 · L11 服务端基线偏差整改项（待签认稿）](w0-baseline/16-l11-remediation.md)**：B3 分支 2 所需的整改项本体，含定量归因、P0–P3 分级治理、责任批次（B11）、复测触发、风险与回退、**5 条待签认条目**；未改动 `theme/css.php` / `theme/header.php` / 第三方资源，D6/D7 不触发。
>
> ③ **治理可行性实测（负面结论，如实归档）**：新增 `src/web/frontend/scripts/probe-l11-lcp.mjs`（不落盘公共壳、route 改写 + control 对照）与 [`2026-11-21-w1-l11-probe.txt`](w0-baseline/baseline-data/2026-11-21-w1-l11-probe.txt)。6 组 × 5 次结果：gray 最优组 LCP p75 仍 **6504 ms**（较 control 改善 12.8%，是 2.5 s 预算的 2.6 倍）；`preload-lcp` 仅改善 4 ms；legacy「异步 CSS」把 CLS 从 0.0362 推到 **0.5793**（超预算 5.8 倍）。**证明分支 1 绝对预算在 混合期物理不可达**（Slow 4G 下 2.5 s 仅允许约 500 KiB 关键路径，而 `semantic.min.css` 单个 629 KB），治理责任明确锚定 **B11 退场**，而非让 W2 卡在当前架构下不可能达成的目标上。
>
> ④ **判定可复测与防伪造**：新增 [`scripts/g2-relative-check.py`](w0-baseline/scripts/g2-relative-check.py) 与 [`2026-11-21-w1-g2-relative.txt`](w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt)，把 G2 三判据中可自动核查的 A（相对无劣化 5/5 PASS）/ B（分支 1 FAIL）/ C（产物预算 PASS）/ D（无 P0 PASS）/ E（告警可用 PASS）固化，F（真实灰度窗口）/ G（生产 p75）显式 N/A；CI 扩至 16 steps 并新增「G2 判定证据一致性」护栏。
>
> **状态（第二轮时点）：G2 仍未放行，W2（B5/B6）继续冻结。** 分支 2 的「经批准」须由 G1 同一签认人书面确认，代理不代签；V5 造数、生产只读观测、真实灰度窗口、V4/P7 仍为独立前置；`A-LCP` 告警保持启用、不静默不调参。安装/卸载脚本继续零改动。**该状态已于 12:14 由第三轮分支 2 签认取代，见下段。**

> **2026-11-21 12:14「采用分支 2」第三轮回填（签认裁定）**：项目所有者在审阅 [16 §6](w0-baseline/16-l11-remediation.md) 五条待签认事项后，以「采用分支 2」指令书面裁定：**第 1 / 2 / 4 / 5 项同意，第 3 项（维持分支 1、W2–W4 冻结至 B11）不选**。签认人与 G1 为同一人（08:08 签认人），符合 §6 末注；代理不代签。完整记录见 [11 · 评审签认记录 §9](w0-baseline/11-review-signoff.md)、[16 §6.1](w0-baseline/16-l11-remediation.md)，机器可读 [`2026-11-21-g2-branch2-signoff.json`](w0-baseline/baseline-data/2026-11-21-g2-branch2-signoff.json)。
>
> ① **按 §5 B3 验收标准 OR 分支 2「与经批准的服务端基线偏差有整改项」**：整改项本体（[16](w0-baseline/16-l11-remediation.md)）与书面批准齐备，叠加实测证据（[`2026-11-21-w1-g2-relative.txt`](w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt)：A 相对无劣化 5/5 PASS、C 产物预算 PASS、D 无 P0 PASS、E 告警可用 PASS、B2 分支 2 PASS）⇒ **G2 门禁有条件放行** ⇒ **W2（B5/B6）解锁，可开工**。这是分支 2 相对分支 1 的实质区别；本轮同步更新 [14 判定书 §2.2](w0-baseline/14-g2-metrics.md)、[`g2-relative-check.py`](w0-baseline/scripts/g2-relative-check.py) 与 CI 证据一致性护栏（新增签认记录字段校验、断言 B 分支 1 仍 FAIL、F/G 仍 N/A、生产放量未放行）。
>
> ② **明确不改变**：绝对 LCP 实测 7592 ms > 2500 ms，**分支 1 仍记 FAIL**，03 §8 阈值一字未改、8.4 s 未写成达标，复核顺延 B11 退场后；`A-LCP` 告警保持启用、不静默不调参，看板继续如实显示超标；L11 治理 P0–P2 全部零落盘，公共壳与第三方资源未改动，D6/D7 不触发；V5 造数、生产只读观测、真实灰度窗口（M9/M10/M12）、V4/P7 保留为**生产全量放量与 W5 终验**的独立前置，不免除、不伪造、不视为已测，**生产全量灰度未放行**；G3/G4 不受本次签认覆盖。
>
> ③ **历史注记说明**：上方「W1 收尾回填」「L10 / G2 专项回填」「继续 G2 第二轮回填」各段中出现的「G2 未放行 / 未达标 / W2 冻结 / 待签认」均为**当时时点状态**，作为决策链存档保留，自本段起以第三轮结论为准。安装/卸载脚本继续零改动；本轮未修改任何运行时代码、未触碰数据库与判题数据、未调整开关（仍默认全关）。

> **2026-11-21 第四轮「继续完善 W1 · 授权审查」回填**：项目所有者授权对 W1 做独立审查与完善，本轮**不新增运行时功能、不重新签认门禁、不修改冻结阈值**。完整审查见 [17 · W1 验收标准逐项审查与完善记录](w0-baseline/17-w1-acceptance-audit.md)，工作报告见 [`report/2026-11-21/1400-w1-acceptance-audit.md`](../report/2026-11-21/1400-w1-acceptance-audit.md)。
>
> ① **补齐可复核性缺口**：§5 B2/B3/B4 共 **14 条验收标准**此前从未逐项回填状态，台账只写「已归档」。17 号文档把每条标准映射到证据与判定：**8 条 PASS / 6 条「部分」**（有证据但未覆盖该条全部文字要求，例如旧 301 HTTP 实测、200% 缩放、后台像素级 D7 视觉回归、轮询压测、DTO↔TS 类型自动一致性校验、旧状态页浏览器级回归），并为每个未闭环子项登记归属（V4/V5/P7 运维、B10、B11、W5 终验与生产放量）。**「已归档」自此明确为批次交付状态，不等于 §5 每条验收标准 100% 闭环**；这不改判、不重新冻结 W2。
>
> ② **审查复跑全绿且未污染证据**：黑盒 56 PASS / 0 FAIL、B3 44 / B4 64 契约单测、前端全门禁与 69 单测、`check:bundle`（raw 78,774 B / gzip 30,840 B / 新增 90,142 B）、G2 判定链与告警演练 3/3、CI 护栏 **11/11**、签认记录字段校验全通过；复跑前后归档逐字节比对，黑盒归档的 1 字节缓存标记差异已还原原始证据。
>
> ③ **处置 10 项审查发现（9 项已修正、1 项登记待授权）**：数据勘误（`slide0.jpg` 309,760 → **310,060 B**，以 `lcp-diagnosis.json` 为准）、资源 `responseEnd` 与归档 JSON 对齐、raw 口径注、未定义术语「D1 混合期」统一为「混合期」、11 §6 补登 L7/L9、本文首行文档状态与 §8 实际用途对齐；其中 **F6 为会咬人的健壮性缺陷**：`g2-relative-check.py` 的 [C] 段原要求 `raw_total == 90_142`，W2 解锁后新增页面产物会误报 FAIL 并把 G2 判回「未放行」，现改为按当前产物实时判定（文件齐全 + raw ≤ 98 KiB），归档字节数降级为漂移提示，gzip 由 CI `check:bundle` 独立保证；**B 仍 FAIL / F·G 仍 N/A / 生产未放量 / 代理不自批等防伪造断言一字未改**。`static/app/assets/` 中 6 个未被 manifest 引用的历史产物**不清理**（删除守卫 + D2 回滚保留要求），登记为 B11 引用核查候选；**F10（待用户授权）**：`docs/w0-baseline/` 与 `report/2026-11-21/` 全部资产未被 git 跟踪（`git ls-files` = 0、未被 ignore），而 CI 多个 step 直接依赖这些路径，干净 checkout 上会失败 —— 本地护栏 11/11 不等于 CI 可运行，补提交须用户单独授权，本轮未执行任何 git 写操作。
>
> ④ **明确不改变**：12:14 分支 2 签认、G2 有条件放行、W2（B5/B6）解锁、**绝对 LCP 分支 1 仍 FAIL**（7592 ms > 2500 ms，阈值未改）、`A-LCP` 保持启用、L11 治理 P0–P2 零落盘、**生产全量灰度未放行**（V5 / 生产只读观测 / 真实灰度窗口 / V4 / P7 仍为独立前置）；四个安装/卸载脚本继续零改动、灰度开关仍显式全关、未修改任何运行时代码与数据库/判题数据。

> **2026-11-21 第五轮「版本控制闭环 + 审查结论自纠」回填**：项目所有者于 14:17 明确授权「可以 git add 和提交」，工作报告见 [`report/2026-11-21/1420-version-control-and-f11.md`](../report/2026-11-21/1420-version-control-and-f11.md)。
>
> ① **F10 闭环**：`docs/w0-baseline/` 全部基线资产、判定书、签认记录、实测证据、`report/` 报告、前端 W0/W1 源码（22 组件 / Storybook / 遥测 / 构建产物）与 `.github/workflows/frontend-ci.yml` 按显式白名单纳入版本控制并提交，提交后以 `git ls-files` 复核 CI 依赖路径全部存在 —— **干净 checkout 的 CI 阻断自此解除**；本地护栏 11/11 的适用范围不变（仍不代表生产放量）。
>
> ② **F11 审查结论自纠**：提交前 `stat -c %s` 复核发现 `slide0.jpg` 磁盘大小确为 **309,760 B**，与归档事实源的 **310,060 B** 差 300 B 属 HTTP 响应头开销，**两者各自成立、并非抄写错误**。因此第四轮 ③ 中「数据勘误 309,760 → 310,060 B」的**性质**改判为「口径统一」（浏览器资源计时口径 vs 磁盘文件口径），14 §4.2 / 16 §2.2 的口径注已改写；表格数值、L11 归因、绝对 LCP FAIL 与 12:14 签认一律不变。第四轮原文作为历史快照保留。
>
> ③ **提交边界（不擅自动的部分）**：**不 stage 118 个 `D`（删除）状态**（104 个 `report/2026-11-17/` 历史报告 + 13 个旧图片 + `src/install/settle.php`，历史重写遗留，需用户另行确认）、**不 stage `install.sh` 的历史未提交改动**（冻结脚本，非本轮引入，不修改 / 不回滚 / 不固化）、**不 stage `.Trash-0/` 回收站与构建缓存**（`.gitignore` 补忽略规则）。不 push、不改分支历史。以上三项作为遗留项登记，等待用户单独指定。
>
> ④ **不改变**：G1 / G2 全部签认结论、W2 解锁、绝对 LCP 分支 1 FAIL、生产全量灰度未放行、V4/V5/P7 外部前置、四个安装/卸载脚本零改动、灰度开关显式全关、运行时代码零改动。

> **2026-11-21 第六轮「清理 118 个历史遗留删除」回填**：项目所有者于 14:30 授权「`git add -u` 处理那 118 个删除」，工作报告见 [`report/2026-11-21/1432-cleanup-118-deletions.md`](../report/2026-11-21/1432-cleanup-118-deletions.md)。
>
> ① **仓库与磁盘对齐**：104 个 `report/2026-11-17/` 历史报告、13 个主题合并时废弃的旧图片、1 个 `src/install/settle.php`（已移除的成就结算功能）从版本控制中删除，仍可从父提交取回、可回滚。**执行用显式路径限定的 `git add -u --`，不是裸 `git add -u`** —— 后者会连带暂存 `install.sh` 的历史 `M`，超出授权范围；该改动继续留在工作区，仍是唯一未提交条目。
>
> ② **提交前核查**：指向被删文件的 Markdown 本地链接 **0 个**；旧图片名在运行时代码中仅 3 处命中，其中 `verify-b3.php` 的 `slide1/2.jpg` 是字符串 fixture。**登记两处发现但不擅自改**：`src/web/static/css/hoj.css:27,129` 仍引用已不存在的 `menu_bg.png`（该 CSS 由 `admin/admin-header.php` 真实加载，后台存在既有 404，非本次删除引入）→ B11 后台样式清理候选；`docs/migration*` 三份文档仍有 `settle.php` 的过时迁移核对描述 → 文档清理候选。
>
> ③ **不改变**：G1 / G2 全部签认结论、W2 解锁、绝对 LCP 分支 1 FAIL、生产全量灰度未放行、V4/V5/P7 外部前置、四个安装/卸载脚本零改动、灰度开关显式全关、运行时代码零改动。未 push、未改分支历史。

> **2026-11-21 第七轮「W2（B5/B6）落地」回填**：项目所有者下达「开始 W2 阶段的落地」，依据 12:14 分支 2 签认解除的 W2 门禁实施 B5 题目列表 + B6 题目详情与内容渲染链。工作报告见 [`report/2026-11-21/1617-w2-completion.md`](../report/2026-11-21/1617-w2-completion.md)。
>
> ① **B5 闭环**：新增 `src/web/include/problem_list_dto.php`（纯函数层 + 查库 build，复刻旧 `pages/problem/problemset.php` 的筛选优先级 `search > title > algorithm > source > resource > all`、`page_cnt=50`、`LIMIT offset,50`、管理员 / `$OJ_FREE_PRACTICE` / 普通用户三分支隐藏题规则、`MIN(result)>=4` 的 AC/尝试状态）、`src/web/api/v1/problems.php`、`src/web/theme/problem/problemset_v2.php`；`theme/problem/problemset.php` 首个 PHP 块插入开关分支（关闭时逐字节不变）；`frontend/src/app/problemset.ts` 从 B1 占位重写为原生 DOM 渐进增强（无刷新筛选/分页、`AbortController` 取消、`seq` 迟到响应忽略、`pushState`/`popstate` URL 同步、`history.state.ojPlScroll` 滚动恢复、错误态保留旧数据、320px 表格转卡片、零 `innerHTML`）。DTO 只返回纯文本 `title`/`source`/`tags`，数据岛用 `JSON_HEX_TAG|AMP|APOS|QUOT`，不消费 `$view_problemset` 的拼好 HTML 行。
>
> ② **B6 闭环**：新增 `src/web/include/problem_dto.php`、`src/web/api/v1/problem.php`（D1 物理映射 `?id=1000`）、`src/web/theme/problem/problem_v2.php`；`theme/problem/problem.php` 首个 PHP 块插入开关分支。v2 模板**在任何输出之前**等价复刻 `statement_pdf=1` 的 PDF 直出与 404（旧模板的 `readfile()` 在模板内，若先 `return` 会破坏 PDF），首屏题面以 `<pre class="oj-pd-raw">` 纯文本可读输出，保留 `#description` 锚点与 `$OJ_AINO` 反作弊脚本；`sections` 中 `description/input/output` 为 markdown 源码、`hint` 经 `bbcode_to_html()` 标记 `html_sanitized`，`stats_masked` 表达 NOIP 统计隐藏。`frontend/src/app/problem.ts` 实现 `marked`/`markdown-it` → `DOMPurify.sanitize()` → `DOMParser` → `DocumentFragment` → `SyntaxHighlighter` / `MathJax` / 样例复制 / TOC 高亮 / B9 上下文与滚动恢复，DOMPurify 缺失时保留纯文本不注入 HTML。Markdown/MathJax/高亮/复制沿用 `theme` 既有全局脚本，B5/B6 专用 CSS 内联在 PHP 模板，**均不进 Vite 产物**以守住预算。
>
> ③ **验证与证据（全部实测，不伪造）**：`php -l` 10 个 W2 文件通过；前端门禁 `typecheck` / `lint` / `stylelint` / `format:check` / `test`（69 PASS）/ `build` / `check:bundle` 全绿，初始 JS raw 78,742 B / gzip 31,327 B、新增资源 raw **90,110 B ≤ 100,352 B**（余量 10,242 B）；B5 契约 `verify-b5.php` **54 PASS / 0 FAIL**、B6 契约 `verify-b6.php` **62 PASS / 0 FAIL**；新建 `verify-w2.py` 黑盒 **62 PASS / 0 FAIL**，归档 [`2026-11-21-w2-verification.txt`](w0-baseline/baseline-data/2026-11-21-w2-verification.txt)，覆盖 T1 全关基线零差异（3 页 sha 一致）、T2/T3 灰度注入与 `private, no-store` 及按页隔离、T4/T5 API 契约与错误结构、T6 PDF 边界与回滚三次复测、T7 注入产物内容有效性；`frontend_v2.inc.php` 复跑前后逐字节一致。CI 扩展路径过滤 / PHP 语法清单 / W2 契约测试步骤（15 steps），本地模拟全绿。文档同步 `deployment.md` / `technology-architecture.md` / `web-php-files.md` / `README.md` 与本文台账。
>
> ④ **本轮修复的验收 / 实现缺陷**：TS nullable 窄化（`TS18047`）改用非 nullable 常量绑定而非 `!` 断言；`format:check` 只格式化本轮改动的两个文件；`verify-b5.php` / `verify-b6.php` 静态断言误把注释里的「不引入 cache_start.php」「绝不 innerHTML」当代码命中，新增 `codeOnly()` / `codeHas()` 剥离注释；B6 模板 `($MSG_THIS_CONTEST . $MSG_SUBMIT_RECORD ?? ...)` 的 `??` 优先级隐患改为逐项兜底；**`verify-w2.py` T7 初稿断言 `mySeq` / `sanitizedFragment` 等源码标识符，但 Vite 生产构建会 minify 局部名**，已改为只依赖稳定字符串字面量（`data-oj-pl-form` / `oj-v2-problem-context`）与全局 API 名（`AbortController` / `DOMPurify` / `DOMParser` / `DocumentFragment` / `pushState` / `popstate`），并按 B5/B6 chunk 分组检查 `innerHTML`（W1 的 home / Vue runtime chunk 含 7 处框架内部 `innerHTML`，按页隔离不注入列表/详情页，不纳入该断言）。
>
> ⑤ **dev 边界与顺延（如实登记）**：dev 的 `problem` 表为空（V5 造数受阻），`/api/v1/problems.php` 实测 `items=[] / total=0`、`/api/v1/problem.php?id=1000` 为 404，`problem.php?id=1000` 在入口层即由 `theme/error.php` 结束。因此 B6 真实题面首屏、PDF 权限与懒加载、恶意 Markdown/BBCode 样本、公式快照、题面相对图片、私有题/比赛题权限、NOIP 统计隐藏、管理员内联编辑行为与真实数据行 / 320px / XSS 浏览器级回归 **顺延**，目前由 `verify-b5.php` / `verify-b6.php` 纯函数契约单测与模板静态核对覆盖，**不伪造成功**。
>
> ⑥ **登记未修的实现观察（改代码需另行授权）**：`problemset_v2.php` 在模板内再次调用 `problem_v1_build_list()`，与旧入口已执行的列表 SQL 存在重复查询点，后续评估复用 `$result` 或调整注入方式；`problem_v1_build_problem()` 比赛模式额外查询 `end_time` 以计算 `contest_is_over`，需确认与旧权限语义等价且不引入额外可见字段；`problem_dto.php` 的 `require_once` 链在真实造数环境需再验证无重复定义。以上均不阻断本批交付状态。
>
> ⑦ **明确不改变**：G1 / G2 全部签认结论、W2 解锁、**绝对 LCP 分支 1 仍 FAIL**（7592 ms > 2500 ms，阈值未改）、`A-LCP` 保持启用、L11 治理 P0–P2 零落盘、**生产全量灰度未放行**（V5 / 生产只读观测 / 真实灰度窗口 / V4 / P7 仍为独立前置）；四个安装/卸载脚本零改动（`install.sh` 的 `M` 为冻结前历史状态，未触碰）、灰度开关仍显式全关、未修改数据库与判题数据、未执行任何 git 写操作（W2 新资产待用户授权后入库）、未 push、未改分支历史。

> **2026-11-21 第八轮「W2（B5/B6）独立审查与完善」回填**：项目所有者「继续完善」触发，延续 [17 号 W1 审查](w0-baseline/17-w1-acceptance-audit.md) 风格，对 W2 的 8 条验收标准与第七轮 §⑥ 登记的 3 项实现观察做独立审查。审查记录见 [`docs/w0-baseline/18-w2-acceptance-audit.md`](w0-baseline/18-w2-acceptance-audit.md)，工作报告见 [`report/2026-11-21/1749-w2-audit-and-refinement.md`](../report/2026-11-21/1749-w2-audit-and-refinement.md)。
>
> ① **逐项对照结论**：B5 4 条 + B6 4 条 = **3 PASS / 5 部分 / 0 未完成**。PASS 为 B5-4 / B6-4（关闭开关旧页面逐字节不变）与 B5-2（服务端筛选 / 分页 / 隐藏题语义）；「部分」均因 dev 空题库（V5 造数受阻）导致真实浏览器 / 真实 DB 实测顺延，或证据仅为静态 / 契约级。**「已归档」不扩大解释为每条标准 100% 闭环**，不改变第七轮归档与 G2 签认。
>
> ② **三项实现观察结案**：`problemset_v2.php` / `problem_v2.php` 重复查询确属事实，但为 W1「旧入口零改动 → 模板层切换」范式固有代价，消除需改旧入口并与 B5-4 / B6-4 硬约束冲突 → **设计取舍不改**；`contest_is_over` 与 `contest-check.php:82` 数学等价（同一严格不等式）、`strtotime` 失败时新逻辑更保守、且该字段不参与权限判定 → **等价**，但**新发现** `api/v1/problem.php` 不经 `pages/problem/problem.php`、因此不执行 `contest-check.php` 的 subnet / 密码 / 未开始 / 限时赛把关 → **API 端点比赛模式权限弱于页面入口**，本轮不改行为（属架构决策，触及 B6-2），已修正「严格复刻」注释并登记为 **W5 终验 / 生产全量灰度放量独立前置**；`require_once` 共加载链无缺陷，补 1 条契约断言闭环。
>
> ③ **可安全闭环修复（4 文件）**：`problem_v2.php` 对 `format=html_sanitized` 首屏 `strip_tags` 去标签后再转义（无 JS 时不暴露 `<p>` / `<div class="md">` 字面量；前端仍从数据岛取原始内容经 DOMPurify 注入）；`verify-b6.php` 新增 2 条断言（共加载链 + `strip_tags` 静态核对），**62 → 64 PASS**；`api/v1/problem.php` 与 `problem_dto.php` 注释精确化。**未改**前端 TS / 产物 / manifest、两个旧入口、旧模板分支后字节、灰度开关、四个安装/卸载脚本。
>
> ④ **复跑与证据保护**：`php -l` 10/10；B5 **54 PASS**、B6 **64 PASS**、黑盒 **62 PASS / 0 FAIL**、`check:bundle` **PASS**（初始 JS raw 78,742 B / gzip 31,327 B；新增资源 90,110 B ≤ 100,352 B）；`frontend_v2.inc.php` 复跑前后逐字节一致且仍显式全关。`verify-w2.py` 复跑归档差 3 行（T1 缓存标记 1 字节、`T7` 资源枚举行序），与 17 号文档 §2 的 W1 同类良性漂移一致、与本轮改动无关，**已按证据保护规则还原原始归档**，复跑结论只登记不覆盖。
>
> ⑤ **新发现 5 项**：F1 NOIP keyword 默认 `'noip'`（非缺陷，与 W1 `home_dto.php` / `submission_dto.php` 惯例及 `db_info.inc.php.example` 一致，不改）；F2 首屏 `html_sanitized` HTML 字面量（**已修复**）；F3 错误页 `$used_in_contests` 信息降级（可接受）；F4 比赛模式空结果旧入口 warning（DTO 更健壮，非回归）；F5 B5 端点 require 链（dev 200 已覆盖，不改）。
>
> ⑥ **明确不改变**：G1 / G2 签认、W2 解锁、绝对 LCP 仍 FAIL（7592 ms > 2500 ms，阈值未改）、`A-LCP` 启用、**生产全量灰度未放行**（新增的 API 端点比赛模式权限差异并入独立前置）、四个安装/卸载脚本零改动、`install.sh` 历史 `M` 未触碰、灰度开关显式全关、**未执行任何 git 写操作**、未 push、未改分支历史。

> **2026-11-21 第九轮「W2（B5/B6）预算修复与真实 Chromium 浏览器验收收口」回填**：详见 [18 号文档 §10](w0-baseline/18-w2-acceptance-audit.md) 与工作报告 [`2147-w2-final-closure.md`](../report/2026-11-21/2147-w2-final-closure.md)。
>
> ① **产物预算一致性修复**：修正 [`check-bundle.mjs`](../src/web/frontend/scripts/check-bundle.mjs) 漏算 `imports` 共享 JS chunk（`_telemetry-*.js`）导致误报 90,110 B 而 `g2-relative-check.py` 实测 101,037 B 超限 FAIL 的缺陷；`vite.config.ts` 增加生产构建 `__VUE_OPTIONS_API__: false` 与 `target: 'es2022'`、`home.css` 去冗余兜底，重建后 6 个产物 raw **91,978 B ≤ 100,352 B**（初始 JS gzip 32,119 B），`g2-relative-check.py` `[C]` 恢复 PASS，G2 证据链重新全绿。
>
> ② **B5 / B6 真实缺陷闭环**：`problemset.ts` 修复 `pushState` 前未用 `replaceState` 写回当前滚动、补充 `syncForm()` 清空/前进后退同步与 `show_tag` 显隐开关；`problemset_v2.php` 修复 320px 视口长文本横向溢出（349 → 320 px）；`problem_dto.php` 修复 `$contestRows === []` fail-open 并补齐 `in_subnet_of_contest()`（先查存在性防返回 `null` 误报 403）、`privilege c{cid}` 与限时赛 `loginlog` 只读到期校验；`problem_v2.php` 补齐 `can_view_source`「全局提交记录」与 `$PID[$pid]` 本场记录参数。
>
> ③ **全量验证通过**：`verify-b5.php` **57 PASS**、`verify-b6.php` **67 PASS**、前端门禁与单测 **69 PASS**、`verify-w1.py` **56 PASS**、`verify-w2.py` **62 PASS**、[`verify-w2-browser.mjs`](../src/web/frontend/scripts/verify-w2-browser.mjs) 真实 Chromium **28 PASS / 0 FAIL**（归档 [`2026-11-21-w2-browser-verification.txt`](w0-baseline/baseline-data/2026-11-21-w2-browser-verification.txt)）；dev 空题库下的真实 DB 权限矩阵、真实题面公式快照与真实 PDF 文件 HTTP 权限仍顺延 V5 / W5，不伪造、不放行生产全量灰度、不改安装/卸载脚本。

## 9. 首批启动建议

1. **本次交付只做批次拆分**，不改任何运行时代码；批次计划评审通过后再按批次开工。
2. 首批建议 **B0 + B1**：两者都不改变线上行为，却能冻结基线与契约、验证构建与回滚；这是后续所有批次的前置。
3. B1 完成后 **B2 与 B4 并行**（组件库与状态 DTO 无相互依赖），B3 待 B2 完成后启动，作为首个用户可见批次验证全链路。
4. **B9/B10 不得提前**：必须等 G3 门禁（安全、权限、压测、回滚演练）签认，且 dev 实例完成建题 + 传数据的判题端到端验证。
5. 任何批次需要改变 D1–D8 决策、目录结构或部署配置时，先更新本文档与主方案对应章节，再实施。
6. **安装/卸载脚本默认不随任何批次更新**：`deploy.sh`、`install.sh`、`uninstall.sh`、`uninstall-full.sh` 只有在用户人为指定需要更新时才修改；计划/决策中的相关条目一律先登记为「待指定」，不得因为「方案已写明」或「单独确认过」而自动实施。
