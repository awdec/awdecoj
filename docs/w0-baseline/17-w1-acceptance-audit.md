# 17 · W1 验收标准逐项审查与完善记录（B2 / B3 / B4）

> 日期：2026-11-21（W1 收尾后的独立审查轮）
> 授权：项目所有者「继续完善 W1，我授权你审查」——授权范围为**审查与完善 W1 交付**，不含重新签认门禁、修改冻结阈值、放行生产或更新安装/卸载脚本。
> 定位：把 [分批落地计划 §5](../frontend-modernization-batches.md) 中 B2 / B3 / B4 的 **14 条验收标准**与已归档证据逐条对齐，登记证据强度与未闭环子项，并修正审查中发现的文档 / 脚本缺陷。
> 上游：[§5 B2/B3/B4 验收标准](../frontend-modernization-batches.md) · [§6 通用 DoD](../frontend-modernization-batches.md) · [11 · 评审签认记录](11-review-signoff.md) · [14 · G2 判定书](14-g2-metrics.md) · [16 · L11 整改项](16-l11-remediation.md)
> 事实源：`baseline-data/` 实测归档、`dashboard/alerts.json`、`src/web/static/app/manifest.json`、前端与 PHP 测试资产。

---

## 1. 审查结论（先读）

1. **W1 的代码交付、自验、实测归档、台账与工作报告均已完成且可复现**：本轮实跑黑盒 56 PASS / 0 FAIL、B3 44 / B4 64 契约单测、前端全门禁与 69 单测、G2 判定链与告警演练、CI 护栏 11/11 全部通过（§2）。
2. **但「已归档」是批次交付状态，不等于 §5 每条验收标准 100% 闭环**。14 条中 **8 条 PASS、6 条「部分」**（证据存在，但未覆盖该条文字的全部要求）。此前全库没有任何一份文档把验收标准逐条映射到证据与判定，本文件补齐这一可复核性缺口。
3. **未闭环子项全部有明确归属，且不改变 2026-11-21 12:14 的裁定**：V4 / V5 / P7（运维权限）、B10（轮询压测与会话迁移）、B11（退场后的 D7 全量视觉回归与绝对 LCP 复核）、W5 终验与生产全量放量。**G2 仍为「分支 2 有条件放行」、W2（B5/B6）仍解锁、绝对 LCP 分支 1 仍 FAIL、`A-LCP` 仍启用、生产全量灰度仍未放行**。
4. 本轮**未修改任何运行时代码、数据库、判题数据、灰度开关（仍显式全关）、四个安装/卸载脚本（继续冻结）、冻结阈值或既有书面签认结论**。修正限于文档勘误、台账回填与一个判定脚本的健壮性缺陷（§4）。
5. **F10 已闭环（14:17 用户授权「可以 git add 和提交」）**：`docs/w0-baseline/` 全部资产、`report/` 报告、前端 W0/W1 源码与 CI 工作流已纳入版本控制并提交；118 个历史重写遗留的 `D`（删除）状态、`install.sh` 的历史未提交改动与 `.Trash-0/` 回收站目录**未纳入该次提交**，见 §4.1 与 [提交轮工作报告](../../report/2026-11-21/1420-version-control-and-f11.md)。**14:30 用户单独授权后，118 个 `D` 已按显式路径清理**（第六轮，见 [清理报告](../../report/2026-11-21/1432-cleanup-118-deletions.md)）；`install.sh` 的历史 `M` 仍是工作区唯一未提交条目。两次提交都不触碰任何门禁裁定与冻结口径。

---

## 2. 复跑与证据保护

审查以「真实复跑 + 只读重算」核对文档声明，并**先备份再复跑、逐字节比对、必要时还原**，避免审查动作本身污染已归档证据。

| 复跑项 | 结果 | 归档影响 |
|---|---|---|
| `g2-relative-check.py --fail-on-gate` | exit 0；A/B2/C/D/E PASS、B FAIL、F/G N/A、生产未放行 | `2026-11-21-w1-g2-relative.txt` 复跑前后**逐字节一致** |
| `monitor-dashboard.py --selftest` | exit 0；CASE1/2/3 = 3/3 PASS | `2026-11-21-w1-alert-selftest.txt` **逐字节一致** |
| CI 证据一致性护栏（11 条断言） | **11/11 PASS**；签认记录字段校验 PASS（`agent_self_approval=false`、生产 `NOT_RELEASED`、W2 `UNLOCKED`） | 只读 |
| **干净 CI checkout 可用性** | **已解除（提交后 `git ls-files` 复核）** | 审查时 `git ls-files docs/w0-baseline` = 0（F10 阻断）；14:17 授权入库后，护栏依赖的签认 JSON / 契约单测 / 告警文件 / 视觉基线均已跟踪，见 §4 F10 与提交轮报告 |
| 前端全门禁 | `typecheck` / `lint` / `stylelint` / `format:check` / `test` **69 PASS** / `check:bundle` 通过 | 不写归档 |
| `check:bundle` 权威值 | 初始 JS **raw 78,774 B / gzip 30,840 B**；新增资源 **raw 90,142 B** ≤ 98 KiB | 与 14 §4.3 一致 |
| B3 / B4 契约单测（不连库） | **44 PASS / 0 FAIL**、**64 PASS / 0 FAIL** | 只读 stdout |
| `verify-w1.py`（dev 在线） | **56 PASS / 0 FAIL** | 见下 |
| `alerts.json` / `web-vitals.json` / `lcp-diagnosis.json` 只读重算 | p75、资源体积、规则触发数与文档声明一致（勘误见 §4 F1/F2） | 只读 |

**黑盒复跑的一处观察**：`verify-w1.py` 复跑后归档仅差 1 字节——首页原始响应长度 `13154 → 13155 B`（`<!-- cached -->` 类缓存标记长度差异），而归一化后的 sha256 仍为 `493e2984f0bd`，T1 零差异判定不受影响。为保持历史归档原样，**已还原原始 `2026-11-21-w1-verification.txt`**；复跑结论（56 PASS / 0 FAIL）登记于本文件，不覆盖证据。

**只读重算结果**（从归档 JSON 重新计算，非抄文档）：`runs=5`、`gatePass=false`、`configRestored=true`；legacy p75 `8424 / 152 / 0.0362`、gray p75 `7592 / 16 / 0.036`；10/10 `variantMatch`；`slide0.jpg = 310,060 B @ 8304 ms`、`semantic.min.css = 628,645 B @ 5443 ms`；告警规则 10 条、真实触发 `A-LCP`、遥测 19 事件、`page_view` 10、`LCP p75 = 7592 ms (n=9)`。

---

## 3. §5 验收标准逐项核对矩阵

判定分三档：**PASS**（有直接证据覆盖该条要求）／**部分**（有证据，但未覆盖全部文字要求，或为静态 / dev 预演口径）／**未完成**（明确缺证据）。「部分」**不等于失败**，也不改变批次归档与门禁状态。

### 3.1 B2 · 设计系统与公共壳组件库（5 条）

| # | §5 验收标准（摘要） | 证据 | 判定 | 未覆盖部分与归属 |
|---|---|---|---|---|
| B2-1 | 组件只消费令牌、不硬编码判题色 | `src/styles/tokens.css`、`src/lib/componentManifest.ts`、`tokens.test.ts`(7)、`verdicts.test.ts`(5)、`COMPONENTS.md` | **PASS** | 静态约束 + 单测；无人工视觉评审签字，按 09 §3.2 由组件测试替代 |
| B2-2 | axe 严重/致命为 0；全键盘可操作；**200% 缩放**与 320px 布局不破 | [`2026-11-21-w1-component-axe.txt`](baseline-data/2026-11-21-w1-component-axe.txt) 23 story / serious·critical=0；[`…-visual-baseline.txt`](baseline-data/2026-11-21-w1-visual-baseline.txt) 320px 横向溢出 0；`components.test.ts`(13) 键盘 / 焦点陷阱 / Esc | **部分** | **200% 缩放无独立归档证据**（视觉基线为浅深 × 桌面/移动 × full/reduced，不含缩放档）。建议 B11 全量复验 QUA-05 时补齐 |
| B2-3 | 减少动态效果下入场 / 视差 / 自动轮播禁用且功能完整 | `motion.test.ts`(4)、`MotionProvider.stories.ts` reduced story、视觉基线 reduced 组 8 张、`home.test.ts`(4) | **PASS**（组件 / 基线层） | 线上首页岛屿的 reduced 行为未做真实浏览器逐项复验；B3 竖切 gray 下留待全量视觉回归 |
| B2-4 | **后台代表性页面视觉回归通过（D7）** | [`2026-11-21-w1-verification.txt`](baseline-data/2026-11-21-w1-verification.txt) T5：`/admin/`、`/admin/problem/problem_list.php` 200、无注入；[10 §S6](10-rollback-drill.md) 同口径冒烟 | **部分** | 实际是**冒烟（HTTP 200 + 无 v2 注入 + 静态核对 `#csrf`）**，不是像素级视觉回归；全库无后台视觉基线。D7 原文要求「视觉回归」，**B11 删除公共壳前必须补齐**，见 04 SEC-08 / QUA-05 |
| B2-5 | 会话保活 iframe 与 `theme/js.php` 的 `#csrf` 注入仍存在（D6） | T5 两项 PASS；`verify-b3.php` 断言 `csrf_endpoint = /api/csrf.php` | **PASS**（静态存在性） | 非功能回归；按 D6，行为迁移归 B10 |

### 3.2 B3 · 首页首个竖切与质量门禁（5 条）

| # | §5 验收标准（摘要） | 证据 | 判定 | 未覆盖部分与归属 |
|---|---|---|---|---|
| B3-1 | §10.2 预算达标 **或** 与经批准的服务端基线偏差有整改项 | 分支 1 **FAIL**（gray LCP p75 7592 ms > 2500 ms）；分支 2：整改项 [16](16-l11-remediation.md) + [11 §9](11-review-signoff.md) 12:14 书面签认 + [`signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)；[14 §2.2](14-g2-metrics.md) | **PASS（分支 2 口径）** | 绝对 LCP 未达标是**如实保留的 FAIL**，复核顺延 B11；生产全量放量未放行 |
| B3-2 | 现场比赛重定向 / NOIP 排除 / 长期登录刷新 / 30 秒缓存与基线一致 | `verify-b3.php` 4 项静态断言（`index.php:115-118`）；T1 三页 HTML 与 W0 基线零差异；T2 灰度页 `private, no-store` | **PASS**（静态 / 黑盒） | 无真实「现场比赛进行中」窗口的行为级 E2E，依赖 V5 造数 |
| B3-3 | 轮播键盘 / 暂停、reduced 不自动播放、**旧 301 用例全部通过** | 组件与首页单测、Storybook；[12 §3](12-w1-precondition-review.md)：47 条 301 规则清单完整解析，但 dev 未加载兼容层，`PASS=0 / NOT_301=47` | **部分** | **旧根路径 301 与查询串透传的 HTTP 实测未完成（V4 运维权限受阻）**。12 §3 明确「不宣称 47/47 HTTP PASS」；命令见 12 §4.1 |
| B3-4 | 关闭 `frontend_v2.home` 立即回旧首页、无残留新版资源 404 | T3 6 项 PASS；[`…-s4-rollback-drill.txt`](baseline-data/2026-11-21-w1-s4-rollback-drill.txt) S4 真实两版产物切换 **20 PASS / 0 FAIL** | **PASS** | — |
| B3-5 | 核心路径零未处理异常 / 零资源 404 / 零挂载错误 | Web Vitals 10 次运行 `consoleErr / pageErr / 4xx·5xx` 全 0；T7 注入资源 200 且非空；`alerts.json` 异常 0 | **PASS**（dev 预演口径） | 不代表生产；M9 / M10 / M12 需真实灰度窗口，见 14 §5 |

### 3.3 B4 · 判题状态 DTO 与轮询协议样板（4 条）

| # | §5 验收标准（摘要） | 证据 | 判定 | 未覆盖部分与归属 |
|---|---|---|---|---|
| B4-1 | DTO 不含 solution 整行未声明字段；权限矩阵逐角色通过、无越权 | `verify-b4.php` 64 PASS：12 字段白名单、18 个 verdict、终态映射、`can_view` 游客 / 本人 / source_browser / admin / NOIP / 位掩码、六键 visibility | **PASS**（独立进程 fixture，不连库） | 真实 DB 下的权限端到端待 V5 造数 |
| B4-2 | 旧 `status-ajax.php` 默认文本与 `?t=json` 行为完全不变，**旧状态页回归通过** | `verify-b4.php` 两处静态字符串断言；T5 旧端点 `200 / 18 B` 文本协议 | **部分** | 「旧状态页回归通过」**无浏览器级归档证据**；`?t=json` 仅验证分支存在，未比对响应体 |
| B4-3 | 轮询在终态 / 隐藏页 / 卸载 / 网络失败无泄漏请求；**压测确认请求量未放大** | `polling.test.ts`(8)、`contract.test.ts`(10)：终态停止、指数退避、AbortController、失败上限 | **部分** | **压测（请求量放大验证）依赖 V5 造数，未完成**；M13 属 B10，本轮不判定 |
| B4-4 | 契约测试在 CI 运行；**DTO 与 TS 类型一致性有自动校验** | CI `W1 contract tests` step 跑 `verify-b3.php` / `verify-b4.php`；`contract.test.ts`(10) 运行时断言 | **部分** | 类型一致性靠人工对照 + 运行时契约断言，**无 schema 驱动的自动生成 / 自动一致性校验**。建议 B4 维护时从 [05 OpenAPI](05-api-v1-openapi.yaml) 生成 TS 类型并加 CI diff 检查 |

**合计：8 PASS / 6 部分 / 0 完全未完成**（6 条「部分」内含 6 个明确未闭环子项，见 §3.4）。

### 3.4 未闭环子项台账（不新增门禁，只登记归属）

| 子项 | 来源 | 归属 | 当前状态 |
|---|---|---|---|
| 旧根路径 301 HTTP 实测 47/47 | B3-3 / V4 | root 运维（12 §4.1） | 未完成；规则清单已核对，不宣称 PASS |
| 真实数据规模下重采 p75 / 权限端到端 / 轮询压测 | B3-1·B3-2 / B4-1·B4-3 / V5 | root 运维（12 §4.2） | 未完成；dev 空库 |
| `cache_start.php` XFF 补丁灰度 | P7 / L3·L9 | B3 灰度窗口独立评审（12 §2.3） | 草案未应用，**不得在 W1/W2 静默应用** |
| 后台代表性页面**像素级**视觉回归 + 200% 缩放 / 长内容档 | B2-2 / B2-4 / D7 | B11 退场前（04 SEC-08 / QUA-05） | 未完成；现为冒烟 + 组件基线 |
| 旧状态页浏览器级回归、`?t=json` 响应体比对 | B4-2 | B10 / W3 复验 | 未完成 |
| DTO ↔ TS 类型 schema 驱动的一致性自动校验 | B4-4 | B4 后续维护 | 未完成 |
| 绝对 LCP ≤ 2.5 s 复核、`A-LCP` 保持开启 | B3-1 分支 1 / L11 | **B11 退场 Semantic UI 后**（16 §5 触发条件 1） | FAIL 如实保留，未放行生产 |
| 生产只读观测、真实灰度窗口 M9/M10/M12 | G2 | **生产全量放量与 W5 终验**独立前置 | 未完成、不伪造、不视为已测 |

> 以上均**不构成 W2 代码开发批次的开工门禁**——该门禁已由 12:14 分支 2 书面签认解除（[11 §9](11-review-signoff.md) / [14 §2.2](14-g2-metrics.md)）。本表不改判、不重新冻结、不扩大解释为「性能已达标」。

### 3.5 §6 通用 DoD 摘要

| DoD 项 | 判定 | 说明 |
|---|---|---|
| 验收清单全部通过、门禁有书面/数据证据 | **部分** | 见 §3 矩阵；G1 书面签认、G2 分支 2 书面签认齐备 |
| `php -l`、vue-tsc / lint / 单测 / 组件 / 契约测试 | **PASS** | 本轮复跑全绿（§2） |
| Playwright 主路径 + 301 + 权限矩阵；axe 严重/致命 0 | **部分** | axe 与组件级通过；301 HTTP 受阻；权限矩阵为 fixture 单测 |
| 视觉回归浅深 / 桌移 / 长内容 / reduced；后台 D7 | **部分** | 37 张组件基线（含 dark/mobile/reduced）；长内容档与后台像素回归缺 |
| 性能预算与资源预算；无隐藏页轮询 / 卸载泄漏 | **部分** | 资源预算 PASS、绝对 LCP FAIL；泄漏为单测覆盖，非生产实测 |
| XSS / CSRF / 越权 / 封榜 / 源码访问专项 | **部分** | 契约与静态断言覆盖；真实浏览器专项与造数未完成 |
| 灰度开关 / 监控 / 错误上报 / `request_id`；日志无敏感信息 | **PASS** | 19 事件 → `A-LCP` 真实触发；`telemetry.test.ts` 脱敏单测；`--selftest` 3/3 |
| 回滚演练通过 | **PASS** | S4 真实两版切换 20 PASS / 0 FAIL |
| 交付物归档、台账更新、文档同步 | **PASS** | 本轮补齐 §3 矩阵与 §4 勘误，台账 §8 追加第四轮注记 |

---

## 4. 审查发现与处置

| # | 发现 | 性质 | 处置 |
|---|---|---|---|
| F1 | `slide0.jpg` 体积在 11 §6 / 12 §5 / 14 §5 / 16 §2.2 写成 **309,760 B**，与归档事实源 `lcp-diagnosis.json` 的 **310,060 B** 差 300 B | **口径不统一（非数据错误，性质经 F11 改判）** | **已修**：四处统一为浏览器侧 310,060 B 并补双口径注；不改归因结论 |
| F2 | 14 §4.2 / 16 §2.2 资源表的 `responseEnd`（5444 / 3878 / 8305 ms、字体 6932–7253 ms）与归档 JSON（5443 / 3877 / 8304 ms、6945–7267 ms）差 1 ms 或区间偏移 | 证据一致性 | **已修**：表格统一为 JSON 原值并加注；另在 14 §4.3 补 raw 口径说明（78,774 B 为 3 个 JS 合计，78,742 B 为 home 单文件，两者均正确） |
| F3 | 多处文档使用**未定义术语「D1 混合期」**；主方案 / 分批计划只有「混合期总资源」，D1 是扁平 PHP 入口决策 | 术语 | **已修**：分批计划 §8、11、12、16、w0 README、`docs/development-instance.md` 统一为「混合期」；**保留** `signoff.json`、`g2-round2-verification.txt` 与历史工作报告 `report/2026-11-21/1207-g2-round2.md` 中签认当时的原文（事实源 / 历史快照不可改写），在此登记说明。不改变任何裁定 |
| F4 | 11 §6 遗留项表缺 **L7 / L9** 行，但其下方注记引用了 L9；两项原先分散在 10 §7 与 12 §5 | 台账自洽 | **已修**：11 §6 补登两行并指向原始登记处 |
| F5 | 分批计划首行仍标「文档状态：待评审；本文只做批次拆分，不代表已开始实施」，而 §8 已作为执行台账持续回填至第三轮签认 | 状态过时 | **已修**：改为「已评审并作为执行台账持续回填」，主体口径不变 |
| F6 | `g2-relative-check.py` 的 [C] 段要求 `raw_total == 90_142`（W1 归档字节数）才 PASS。W2 解锁后新增页面产物会合法改变体积 → [C] 误报 FAIL → `released=False` → G2 被判回「未放行」、CI 护栏失败 | **健壮性缺陷（会咬人）** | **已修**：改为按当前产物实时判定（文件齐全 + raw ≤ 98 KiB），归档值降级为漂移提示；gzip 预算由 CI 的 `npm run check:bundle` 独立保证。**B 仍 FAIL / F·G 仍 N/A / 生产未放量 / 签认字段校验 / 代理不自批**等全部防伪造断言一字未改；[14 §4.3](14-g2-metrics.md) 已登记 |
| F7 | §5 B2/B3/B4 的 14 条验收标准复选框从未逐项回填状态，台账「已归档」缺逐条证据映射 | 可复核性缺口 | **本文件补齐**：另立逐项核对矩阵，**不勾选、不改写** §5 冻结条文 |
| F8 | `src/web/static/app/assets/` 有 6 个未被 manifest 引用的历史产物（含 `home-BvY4pOua.js` 1 B、`problem-VZgCdMbP.js` 1 B 占位） | 观察项 | **不清理**：删除会触发本机沙箱批量删除守卫；D2 / 回滚手册要求保留至少上一稳定版本；且 `check-bundle` 只统计 manifest 引用文件、灰度注入不读历史文件，无运行时影响。登记为 **B11 引用核查时的清理候选** |
| F9 | 复跑 `verify-w1.py` 后归档首页字节数 `13154 → 13155`，归一化 hash 不变 | 证据保护 | 已还原原始归档；结论 56 PASS / 0 FAIL 记入 §2，不覆盖历史证据 |
| **F10** | `docs/w0-baseline/` 全部资产与 `report/2026-11-21/` 报告**均未被 git 跟踪**（`git ls-files` = 0，且未被 `.gitignore` 忽略）；而 `.github/workflows/frontend-ci.yml` 的 push 路径白名单、PHP 语法 / 单测、W1 契约测试、告警演练、视觉基线完整性、G2 判定护栏都直接读取这些路径 | **交付 / CI 可用性风险（高）· 已闭环** | **14:17 用户明确授权「可以 git add 和提交」**：按显式白名单入库 W0/W1 基线资产、报告、前端源码与 CI 工作流，提交后 `git ls-files` 复核 CI 依赖路径全部存在。**排除** 118 个 `D`、`install.sh` 历史改动、`.Trash-0/`（见 §4.1）。提交不改动任何裁定 |
| **F11** | 提交前 `stat -c %s src/web/image/slide0.jpg` 复核：磁盘大小确为 **309,760 B**；F1 及 [14 §4.2](14-g2-metrics.md) / [16 §2.2](16-l11-remediation.md) 的口径注把它判为「抄写 / 取整偏差」，结论过头 | **审查结论自纠** | **已修**：14 / 16 口径注改为「浏览器资源计时 **310,060 B**（含约 300 B HTTP 响应头）vs 磁盘文件 **309,760 B**，两者各自成立」；F1 性质由「数据勘误」改判为「口径统一」。表格数值未再改动，归因、绝对 LCP FAIL 与 12:14 签认均不变 |

### 4.1 明确不改动的边界

- **不重新签认门禁**：G1（08:08）、G2 分支 2（12:14）均为项目所有者书面裁定，代理不代签、不复核推翻、不调整 03 §8 阈值。
- **不放行生产**：`production_full_rollout = NOT_RELEASED` 不变；V5 / 生产只读观测 / 真实灰度窗口 / V4 / P7 仍为独立前置。
- **不改冻结脚本**：`deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh` 零改动；工作区 `install.sh` 的历史未提交改动非本轮引入，不修改、不回滚。
- **不改运行时**：未改 PHP / Vue / CSS / 公共壳 / 第三方资源 / 数据库 / 判题数据；灰度开关复跑后仍为显式全关（已核验）。
- **不静默应用 P7 补丁**，不把 dev 预演值冒充生产 p75，不伪造错误率 / 回退率。
- **不改归档事实源**：`signoff.json`、`*-verification.txt`、`web-vitals.json`、`lcp-diagnosis.json`、`alerts.json` 均保持原样（F6 修改后的 `g2-relative.txt` 为判定证据生成器重生成，结论未变，见 §5）。
- **git 写操作严格限定范围**：14:17 获授权后执行 `git add` + `commit`（F10 闭环），仅纳入 W0/W1 项目资产；当时**不 stage 任何 `D`（删除）状态**。14:30 用户**单独授权**「`git add -u` 处理那 118 个删除」后，改用**显式路径限定的 `git add -u --`** 清理（非裸跑，避免连带暂存 `install.sh`），见 [第六轮报告](../../report/2026-11-21/1432-cleanup-118-deletions.md)。**`install.sh` 的历史未提交改动自始至终不 stage**（冻结脚本，非本轮引入，不修改 / 不回滚 / 不固化）、**`.Trash-0/` 回收站与构建缓存不入库**。两次提交均不 push、不改分支历史、不 force。

---

## 5. 本轮改动清单与复测

**改动文件（11 个）**

| 文件 | 改动 |
|---|---|
| `docs/w0-baseline/17-w1-acceptance-audit.md` | **新增**：本审查矩阵 |
| `docs/frontend-modernization-batches.md` | 首行文档状态（F5）、§8 追加第四轮审查回填、术语统一（F3） |
| `docs/w0-baseline/11-review-signoff.md` | F1 字节数、F3 术语、F4 补登 L7 / L9 |
| `docs/w0-baseline/12-w1-precondition-review.md` | F1 字节数、F3 术语 |
| `docs/w0-baseline/14-g2-metrics.md` | F1 / F2 数据与口径注、§4.3 raw 口径与 F6 健壮性说明 |
| `docs/w0-baseline/16-l11-remediation.md` | F1 / F2 数据与口径注、F3 术语 |
| `docs/w0-baseline/README.md` | F3 术语、资产清单登记 17、状态行追加审查轮 |
| `docs/development-instance.md` | F3 术语（门禁状态段） |
| `docs/w0-baseline/scripts/g2-relative-check.py` | F6：[C] 不再绑死归档字节数 |
| `report/2026-11-21/1400-w1-acceptance-audit.md` | **新增**：本轮工作报告 |
| `docs/w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt` | 由新生成器**重生成**：结论未变，新增「漂移 +0 B（仅记录）」与 gzip 口径两行；CI 11 条护栏断言仍全 PASS |

**复测命令**

```bash
# 判定链与护栏
python3 docs/w0-baseline/scripts/g2-relative-check.py --fail-on-gate
python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest
# 前端与契约
cd src/web/frontend && npm run typecheck && npm run lint && npm run stylelint \
  && npm run format:check && npm test && npm run check:bundle
cd ../../../.. && php docs/w0-baseline/scripts/verify-b3.php \
  && php docs/w0-baseline/scripts/verify-b4.php
# 黑盒（需 dev 在线；会临时写开关配置并在 finally 恢复显式全关）
python3 docs/w0-baseline/scripts/verify-w1.py
```

> 审查轮复跑结果见 §2；`verify-w1.py` 与 `--selftest` 会覆写同名归档，复跑前请自行备份并逐字节比对（本轮已执行并还原 / 确认一致）。

### 5.1 提交轮补充（14:17 授权后）

F11 自纠与 F10 闭环另改 / 新增以下文件；**不改变 §5 表中审查轮的历史快照**：

| 文件 | 改动 |
|---|---|
| `docs/w0-baseline/14-g2-metrics.md` | §4.2 口径注改为双口径说明（F11） |
| `docs/w0-baseline/16-l11-remediation.md` | §2.2 口径注改为双口径说明（F11） |
| `docs/w0-baseline/17-w1-acceptance-audit.md` | 结论 5、§2 表、F1 性质、F10 状态、新增 F11、§4.1 边界、本小节 |
| `docs/frontend-modernization-batches.md` | §8 追加第五轮回填（提交轮） |
| `docs/w0-baseline/README.md` | 状态行追加提交轮 |
| `.gitignore` | 补 `.Trash-0/` 回收站忽略（防止误提交，不删除任何文件） |
| `report/2026-11-21/1420-version-control-and-f11.md` | **新增**：提交轮工作报告 |

**git 提交范围**：显式白名单 `git add`，非 `-A`；提交后以 `git show --stat`、`git ls-files` 核对 CI 依赖路径，并复跑 G2 判定链与链接检查。当时 118 个 `D` 与 `install.sh` 历史改动保留在工作区；**14:30 用户单独授权后 118 个 `D` 已清理**（见 [第六轮报告](../../report/2026-11-21/1432-cleanup-118-deletions.md)），`install.sh` 的历史 `M` 仍待用户人为指定。

---

## 6. 与既有文档的关系

- [11-review-signoff.md](11-review-signoff.md) §6 / §9：遗留项表补齐 L7 / L9；签认结论不变。
- [12-w1-precondition-review.md](12-w1-precondition-review.md) §5：V4 / V5 / P7 状态不变，仍为生产放量与 W5 终验前置。
- [14-g2-metrics.md](14-g2-metrics.md)：三轮判定演进与「分支 1 FAIL / 分支 2 放行 / 生产未放行」结论不变；本文件只补数据口径与验收矩阵。
- [16-l11-remediation.md](16-l11-remediation.md)：12:14 签认与 P0–P2 零落盘不变；本文件只订正归因数值。
- [分批落地计划 §8](../frontend-modernization-batches.md)：B2/B3/B4 状态仍为「已归档」，追加第四轮审查注记说明该状态的准确含义；第五轮回填记录 F10 版本控制闭环、F11 自纠与提交边界。
- [提交轮工作报告](../../report/2026-11-21/1420-version-control-and-f11.md)：记录提交范围、排除项、验证结果与剩余遗留项；本文件与它的关系为「审查结论 ↔ 落地执行」。
