# 09 · 决策记录（D1–D8 书面定型 / 依赖版本 / 预算 / 验收口径 / 偏差登记）

> 状态：**书面结论已给出，待评审签认**。分批落地计划 §4 要求 D1–D8 必须在 **B1 开工前定型**；D1、D3、D5 涉及部署配置与缓存安全，**不允许先写页面后补**。
> 事实依据：`01`–`03` 的只读调研与 dev 实例实测；上游：[分批落地计划](../frontend-modernization-batches.md) §4、[主方案](../frontend-modernization-plan.md)。
> 本批**不修改任何运行时代码**；下列「B1 待办」是决策的落地要求，不是本批已实施的动作。

---

## 1. 决策总表

| 编号 | 决策项 | 结论 | 影响批次 | 签认要求 |
|---|---|---|---|---|
| D1 | `/api/v1` 物理入口形态 | **采纳默认建议**（扁平 PHP 文件 + query 参数） | B1、B3–B10 | 需签认（部署） |
| D2 | 构建产物进入部署的方式 | **修订采纳**（保留默认原则，细化显式同步规则） | B1 | 需签认（部署） |
| D3 | 页面级开关的存放与缓存键 | **采纳 + 补充**（灰度页 `private, no-store`；登记 XFF 偏差） | B0/B1、B3 | 需签认（缓存安全） |
| D4 | manifest loader 失败降级 | **采纳默认建议** | B1 | 需签认 |
| D5 | 新 API 与页面 HTML 缓存隔离 | **采纳默认建议** | B1/B4 | 需签认（缓存安全） |
| D6 | CSRF 与会话保活的迁移时机 | **采纳默认建议**（B2/B3 保留，B10 迁移） | B2 / B10 | 需签认（安全） |
| D7 | 公共壳与后台的解耦边界 | **采纳默认建议** | 全批次 | 需签认 |
| D8 | 回归环境 | **采纳 + 补充**（实测发现两项前置整改） | B0 起全批次 | 需签认 |

---

## 2. 逐项结论

### D1 · `/api/v1` 物理入口形态 —— 采纳

**结论**：采用扁平 PHP 文件，资源 ID 走 query 参数；主方案 §6.1 的路径仅作**逻辑资源名**。

**事实依据**：当前 Nginx 为 `try_files $uri $uri/ /index.php?$query_string`（`install.sh:403-405`），PHP 文件直接执行；REST 风格 `/problems/{id}` 需新增 rewrite 并同步 `install.sh` 与 dev 实例配置，改动面大且触及部署。

**已固化产物**：`05-api-v1-openapi.yaml` 的 `info.description` 与每个 operation 的 `x-physical-file` / `x-physical-query`：

| 逻辑资源 | 物理文件（`src/web/`） | ID 参数 |
|---|---|---|
| `GET /api/v1/session` | `api/v1/session.php` | — |
| `GET /api/v1/home` | `api/v1/home.php` | — |
| `GET /api/v1/problems` | `api/v1/problems.php` | 分页/筛选 query |
| `GET /api/v1/problems/{id}` | `api/v1/problem.php` | `?id=` |
| `GET /api/v1/submissions` | `api/v1/submissions.php` | 筛选 query |
| `POST /api/v1/submissions` | `api/v1/submit.php` | — |
| `GET /api/v1/submissions/{id}` | `api/v1/submission.php` | `?sid=` |
| `POST /api/v1/submissions/status:batch` | `api/v1/submission-status-batch.php` | body `solution_ids` |
| `GET /api/v1/contests/{cid}/rank` | `api/v1/contest-rank.php` | `?cid=&mode=acm|oi` |
| `GET /api/v1/users/{id}` | `api/v1/user.php` | `?uid=` |

**B1 待办**：按上表建目录与占位；不得擅自新增 rewrite。若评审否决，须在台账记录替代方案及受影响批次。

---

### D2 · 构建产物进入部署的方式 —— 修订采纳

**默认建议**：CI 执行 `npm ci && npm run build`，产物 `src/web/static/app/`（含 manifest 与 hash 资源）随发布包交付；生产机不安装 Node、不执行构建；`install.sh` 的 rsync 清单**显式包含 `static/app/`**，继续排除 `node_modules/`。

**调研发现（与默认建议不一致）**：

1. `install.sh:168-187` 实际为 `rsync -a --delete` + **19 条 `--exclude`，没有任何 `--include`**；`static/` 不在排除清单，按 rsync 默认全包含语义，未来的 `src/web/static/app/` 会被**隐式**同步。
2. `src/web/static/` 当前只有 `css/`、`fonts/`、`js/`，**没有 `app/` 子目录**。
3. `docs/deployment.md:44` 的排除项说明只提 `node_modules`、`.git`、`AGENTS.md`、`docs/`、`report/`，**未提 `static/app`**。
4. `install.sh` 的 `main()` 只编译 C/C++ 判题核心（`build_core()`），**全文无 npm/vite/build 前端步骤**，与「生产机不构建」一致。

**修订结论**：

- 保留四项默认原则：**CI 构建、产物随发布包、生产机不装 Node、继续排除 `node_modules/`**。
- 把「显式包含」细化为四项设计结论。**其中第 1、4 项涉及修改/运行安装脚本，按 [AGENTS.md](../../AGENTS.md)「安装/卸载脚本默认冻结」约定，B1 默认不实施，只有用户人为指定需要更新安装/卸载脚本后才执行**；未获指定时保留为待办并登记为遗留项。第 2、3 项不触及脚本，可照常实施。
  1. 【冻结·待指定】在 `install.sh` 增加**显式规则**（`--include='/src/web/static/app/'` 及必要的父目录规则）或明确注释「依赖 rsync 默认全包含」并加一个同步后存在性校验；显式规则更可审计，且可防止将来误加 `--exclude='static/'`；
  2. 建立 `src/web/static/app/` 产物目录规则（构建输出约定 + manifest 位置），产物目录**不手工修改**；
  3. 同步更新 `docs/deployment.md:44` 的排除项说明，补入 `static/app/` 与 `node_modules/` 的处理口径（纯文档，不依赖脚本改动）；
  4. 【冻结·待指定】在 dev 实例完整走一遍 `install.sh` 同步，核对 `--delete` 范围（B1 风险项）。
- **理由**：隐式全包含当前能工作，但与文档描述不符且不可审计；显式化成本极低，收益是可验证、可回滚、防误伤。

**台账记录**：本项为「修订采纳」，需在分批落地计划 §8 执行台账备注栏写明「D2 修订：显式同步规则 + 文档同步 + dev 演练」。注：显式同步规则与 dev 演练涉及安装脚本，按 AGENTS.md 默认冻结，须用户人为指定需要更新安装/卸载脚本后方可计入完成。

---

### D3 · 页面级开关的存放与缓存键 —— 采纳 + 补充

**结论**：

1. 新增**独立配置文件**，仓库只提交 `.example` 模板（建议 `src/web/include/frontend_v2.inc.php.example`），不提交真实配置；沿用 `db_info.inc.php` 的既有约定。
2. 灰度页面响应**声明 `Cache-Control: private, no-store`**（优先于「把开关状态拼进 `cache_start.php` 缓存键」的替代方案）：理由是当前 `cache_start.php` 按 `$OJ_NAME+HTTP_HOST[+session+IP+user_id]+REQUEST_URI` 生成共享 HTML，改缓存键需要触碰所有页面入口且易遗漏；`no-store` 更直接、可逐页验证。若评审选择「参与缓存键」方案，须在 B1 提供逐页核对证据。
3. 所有配置读取 **`$OJ_NAME` 变量**（生产 `ZSTUOJ`、dev `MYOJ-DEV`），**不得硬编码丢失**，否则灰度用户会拿到另一版本的共享 HTML 缓存。
4. 开关只影响呈现，**不参与授权判断**；支持全局默认关闭、按页面覆盖、按用户组白名单。

**事实依据与偏差登记**：`cache_start.php:11-15` 仍采信 `HTTP_X_FORWARDED_FOR` 生成缓存键，而 `docs/deployment.md:131-134` 声明「客户端 IP 只取 `REMOTE_ADDR`」。该偏差登记为 **P7**，B1 作为缓存安全整改项处理；**B0 不改运行时代码**。管理员会被强制令 `$OJ_CACHE_SHARE=false`（永不共享缓存），此项行为须保持。

---

### D4 · manifest loader 失败降级 —— 采纳

**结论**：PHP 读取 Vite manifest 失败、入口缺失或 JSON 解析失败时，**不输出任何新脚本/样式**，仅渲染旧模板并记录一条错误；**绝不留下空白页**。错误记录页面入口、版本、浏览器、`request_id`，**不记录源码、token、密码**；上报失败不影响旧模板渲染。

**事实依据**：`theme/header.php:34` 输出 `<base href="/">`，新资源一律用**根绝对路径**（D4 原文约束），避免 base 影响相对路径。

**B1 待办**：manifest loader 建议置于 `src/web/include/`；`theme/header.php`/`footer.php` 仅在开关命中时注入入口脚本与 CSS，**不命中时输出与旧版逐字节一致**（G1 门禁项）。

---

### D5 · 新 API 与页面 HTML 缓存隔离 —— 采纳

**结论**：所有 `/api/v1/*` 端点**不引入 `include/cache_start.php`**；响应按资源显式设置缓存头，个性化/权限敏感响应一律 `private, no-store`；`Content-Type: application/json; charset=utf-8`。公开只读资源如需缓存须单独评审。

**事实依据**：`cache_start.php` 按 URI/会话/IP 生成共享 HTML 缓存，直接复用会把 JSON 或跨用户数据串缓存。已固化到 `05-api-v1-openapi.yaml` 的 `info.description` 与各响应定义。

**B1 待办**：新建 api/v1 端点时逐个核对未 `require cache_start.php`。

---

### D6 · CSRF 与会话保活的迁移时机 —— 采纳

**结论**：B2/B3 公共壳改造时**保留** footer 的 session iframe 与 `theme/js.php` 的 form/`#csrf` 行为；到 **B10** 才用具备 401/403、停用账号、网络失败、页面可见性处理的同源适配器替换。

**事实依据**：

- `api/csrf.php` 返回 **hidden input HTML 片段**（非 JSON），Referer 同源校验，token **一次性消费**（`csrf_check.php` 的 `array_splice`），会话最多存 **10 个**；`theme/js.php:31-32` 给所有 form 注入 `#csrf`（重复 id）。
- `api/session.php` 内层 **300 秒**自刷新并检查 `users.defunct='Y'`；`theme/footer.php` 另有 **1200000 ms（20 分钟）** 重设 iframe src。**两个周期不同，替换适配器时须同时覆盖**。
- `$OJ_CSRF` 全仓**无定义** → CSRF 校验默认关闭（偏差 P5）；`?spa` 不是 SPA；`api/service.php` 固定 404，均不复用。
- 另有三套并存的一次性 key：`postkey`（后台）、`getkey`、`csrf_keys`。

**B1 待办**：不触碰上述行为；B8 的 `api/modify.php` 中 `check_post_key.php` 启用属**独立安全评审项**，不与视觉改版捆绑。

---

### D7 · 公共壳与后台的解耦边界 —— 采纳

**结论**：每批次改动 `theme/header.php`/`footer.php`/`css.php`/`js.php` 后，**必须跑后台代表性页面视觉回归**；B11 之前不删除任何前台全局样式或表单脚本。

**事实依据**：后台 `admin/admin-header.php`、`admin/menu2.php` 仍加载前台主题 CSS 与全局脚本，且叠加 Bootstrap 2/3；`theme/js.php` 承担跑马灯、`#csrf` 注入、表格 hover、`window.oj_postkey` 等后台依赖的全局行为。已写入 `04-regression-suite.md` SEC-08 与 QUA-05。

---

### D8 · 回归环境 —— 采纳 + 补充

**结论**：使用 `docs/development-instance.md` 的第二套实例做批次验证；生产与 dev 的开关配置**相互独立**。

| 维度 | 冻结取值 |
|---|---|
| HTTP | `127.0.0.1:8080`（只监听本机） |
| 数据库 | `myoj_dev` / 用户 `myoj_dev`（**禁止使用生产库名 `jol`**，`setup-dev-instance.sh:112-113` 有硬校验） |
| 判题 home | `/home/judge-dev`，UDP 1537，服务 `hustoj-judged-myoj-dev` |
| `$OJ_NAME` | `MYOJ-DEV` |
| Web 根 | 仓库 `src/web`（改 PHP 刷新即生效） |
| `db.sql` | 头几行写死 `jol`，导入 dev 需 `sed` 替换（`install.sh:436-439` / `scripts/setup-dev-instance.sh:410-413` 已实现） |

**本批实测补充的两项前置整改**（详见 `03` §1.1、§7）：

1. dev 实例**未加载 301 兼容层**：47 条旧根路径实测全部 404。B3 前须在 dev 的 nginx server 块补 `include legacy-redirects.conf`，再跑 `check-redirects.sh`。
2. dev 实例**无题目/提交数据**：`problem.php?id=1000` 返回错误页、`status-ajax` 返回查无记录分支。B1 前须按 `docs/deployment.md:91-97` 建题 + 传数据，然后重采真实数据规模基线（M2/M4）。

**禁止**：在开发实例上执行 `deploy.sh` / `install.sh`（`INSTALL_HOME` 固定 `/home/judge`，会波及生产）；B1 的 rsync 演练须按计划单独、显式确认后进行。

---

## 3. 依赖版本冻结

### 3.1 现有第三方资源（精确版本，来自 `docs/frontend-deps.md`）

| 库 | 版本 | 库 | 版本 |
|---|---|---|---|
| jQuery | 3.6.1 | Semantic UI | 2.4.2 |
| MathJax | 3.2.0 | marked | 0.7.0 |
| markdown-it | 14.1.0 | DOMPurify | 3.2.6 |
| Chart.js | 2.7.2 | ECharts | 5.1.1 |
| Clipboard.js | 1.7.1 | ACE Editor | 1.3.3 |
| Bootstrap CSS（后台） | 3.3.0 | Bootstrap JS（后台） | 3.4.1 |
| Bootstrap 2 遗留目录 | 2.0.1 | `bootstrap/` 混合目录 | 不原地修改 |

**硬约束**：升级第三方库采用「新增独立目录 / npm 依赖 + 改引用」，**不原地覆盖** `ace/`、`kindeditor/`、`mergely/`、`bootstrap/`、`highlight/`（AGENTS.md 硬约束，B11 延续到 npm 依赖）。

### 3.2 新增 npm 依赖（冻结技术线与大版本，精确 patch 由 B1 lockfile 固化）

| 领域 | 冻结技术线 | 说明 |
|---|---|---|
| 视图 | Vue 3 + TypeScript + SFC | 岛屿渐进迁移 |
| 构建 | Vite 多入口 + `npm ci` + lockfile | 内容 hash、manifest |
| 服务端状态 | `@tanstack/vue-query` 5.x | 缓存、去重、轮询生命周期 |
| 客户端状态 | Pinia 2.x/3.x | 仅会话摘要、外观偏好、比赛上下文 |
| 样式 | CSS Design Tokens + CSS Modules + PostCSS | 不整体引入 UI 框架 |
| 弹层 | 自建或 Floating UI | 不引入 Element Plus / Ant Design Vue |
| 动效 | CSS / Vue Transition / WAAPI | 复杂时间线才评估 GSAP（须证明体积收益） |
| 测试 | Vitest + Vue Test Utils + Playwright + axe-core + Lighthouse CI | 单元/组件/E2E/无障碍/性能 |
| 质量 | ESLint + Prettier + Stylelint + `vue-tsc` | CI 门禁 |
| 运行时 | Node.js 22 LTS（CI 与开发机） | **生产机不安装 Node**（D2）；本机 managed Node 22.22.2 可作开发基线 |

**冻结规则**：

1. 精确版本号在 **B1 `npm ci` 前由 `package-lock.json` 固化并经评审签认**，本批只冻结技术线与大版本，符合主方案 §4.2「依赖版本在实施时统一锁定，不追逐未经回归的最新版」。
2. 新增依赖须做漏洞扫描与许可证检查；不引入未经评审的重依赖（GSAP、Storybook 等须单独证明体积/维护收益）。
3. `@vitejs/plugin-vue`、`typescript`、`vue-tsc` 等版本须与 Vue/Vite 大版本兼容，B1 用 `npm ci` 在干净环境验证可复现。
4. `src/web/frontend/node_modules/` 必须被 `.gitignore` 与 `install.sh` 的 rsync 排除，产物只提交 `static/app/` 构建结果。

---

## 4. 性能预算与验收口径冻结

沿用主方案 §10.2，本批补充基线参照值与复测口径（详见 `03` §8）：

| 指标 | 冻结目标 | 口径 |
|---|---|---|
| LCP | ≤ 2.5s | p75，Slow 4G，≥5 次有效运行 |
| INP | ≤ 200ms | 同上 |
| CLS | ≤ 0.1 | 同上 |
| 新增现代入口初始 JS | 单页 gzip ≤ 170 KiB | ACE/MathJax/ECharts/WASM 不计入，但不得首屏隐式加载 |
| 混合期总资源 | 相对基线无评审 ≤ +10% | **基线 983 KiB（未压缩）⇒ 上限约 1,081 KiB** |
| 主交互长任务 | 单个 < 50ms | Performance 面板 |
| 请求行为 | 无重复无限轮询、无隐藏页持续高频请求、无卸载后更新 | 网络录制 |
| 控制台 | 核心路径零未处理异常、零资源 404、零挂载错误 | E2E |
| 可访问性 | WCAG 2.2 AA；axe 严重/致命 = 0 | 全键盘、200% 缩放、320px |

**复测阈值**：HTTP 层响应体积偏差 0（或 ≤3 字节且缓存标记不同）；Web Vitals p75 相对偏差 ≤ 10%，超出须先排查环境/缓存/数据规模。若 PHP 首屏或数据库本身超预算，记为**服务端基线问题单独治理**，不得通过延迟前端指标定义掩盖。

**数据规模口径**：题目 ≥1000、提交 ≥10000、用户 ≥500、比赛 ≥20、榜单 ≥500 行（详见 `03` §3）；当前 dev 未满足，须先造数。

---

## 5. 偏差登记（文档 ↔ 代码，B0 只登记不改代码）

| # | 偏差 | 影响批次 | B0 处理 |
|---|---|---|---|
| V1 | D2：`install.sh` 无 `--include`，`static/app/` 不存在，`docs/deployment.md` 未提 `static/app` | B1 | 已纳入 D2 修订结论，列 B1 四项待办；其中脚本类（第 1/4 项）按 AGENTS.md 默认冻结，待用户人为指定 |
| V2 | D3：`cache_start.php` 采信 `X-Forwarded-For`，与 `docs/deployment.md`「只取 REMOTE_ADDR」冲突 | B1 | 登记为 P7，纳入 D3 补充 |
| V3 | `cache_end.php:12-15` 文件缓存写入分支被注释，无 APCu/Memcache 时不落盘 | B1 | 登记；`03` 已记录 dev 实测 `cache/` 文件数 0 但响应出现 `<!-- cached -->` |
| V4 | dev 实例未加载 `legacy-redirects.conf`，47 条 301 实测 404 | B3/B11 | 登记；`check-redirects.sh` 与归档留痕；列 D8 前置整改 |
| V5 | dev 实例无题目/提交数据 | B1 起 | 登记；`03` §3 造数要求、§7 M2/M4 待测项 |
| V6 | `pages/problem/portal.php:145` 的 `require("theme/".basename(__FILE__))` 字面为 `theme/portal.php`，实际模板在 `theme/problem/portal.php` | B1 复核 | 登记；`01` §7 待复核项，不在本批修改 |
| V7 | 保活两个周期不同（footer 20 分钟重设 src / `session.php` 内层 5 分钟自刷新）；`docs` 只提 300 秒 | B10 | 登记；纳入 D6 结论 |
| V8 | `api/status-ajax.php` 的 `?q=user_id` 鉴权旁路、`?t=json` 未脱敏、状态机阈值三处不一致、`$OJ_CSRF` 默认关闭、`contest_type` 位 256 语义不一致 | B4/B10 | 已在 `02` §9 登记为 P1–P8，并写入 `04` 用例与 `05` DTO 约束 |

**处理原则**：B0 是零运行时改动的基线批次，以上偏差**全部只登记、不修改**；任何修复必须在其归属批次内单独评审、单独灰度、单独回滚。

---

## 6. 评审与签认要求

1. 本文件与 `01`–`08` 一并评审；**D1、D3、D5 为硬约束**，评审若否决默认建议，须在分批落地计划 §8 台账记录替代方案、理由与受影响批次。
2. 需要签认的角色/项：部署配置（D1/D2）、缓存安全（D3/D5）、安全（D6）、G1 门禁签认人名单。
3. 签认后更新 [分批落地计划](../frontend-modernization-batches.md) §8 执行台账：B0 状态 → `已归档`，备注写入「D2 修订」「V4/V5 前置整改」。
4. **B1 开工前置清单**（缺一不可）：
   - [ ] 本目录资产评审通过，D1–D8 书面签认；
   - [ ] dev 实例补 include 301 兼容层，`check-redirects.sh` 全 PASS；
   - [ ] dev 实例建题 + 传数据，补齐 M2/M4 基线；
   - [ ] 精确依赖版本与 lockfile 方案评审通过；
   - [ ] G1 门禁签认人确定；
   - [ ] 用户**人为指定**是否允许 B1 更新 `install.sh` 等安装/卸载脚本；未指定时脚本按 AGENTS.md 默认冻结，D2 第 1/4 项顺延为遗留项（公共壳改动仍需 dev 冒烟）。

> **补充约定（2026-11-20）**：安装/卸载脚本（`deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`）默认冻结，只有用户人为指定需要更新时才修改；本清单只把「用户是否指定」作为前置判断，不再以「按高风险约定单独确认后即可改」为前提。设计结论、文档说明与待办清单不受此限，可照常产出。
