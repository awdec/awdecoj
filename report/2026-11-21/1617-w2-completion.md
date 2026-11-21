# 工作报告 · W2（B5 / B6）落地（2026-11-21 16:17）

## 一、任务目标

项目所有者下达「开始 W2 阶段的落地」，依据 `docs/frontend-modernization-batches.md` §5 实施：

- **B5 题目列表**：DTO 驱动的题目列表页 + `/api/v1/problems` 端点 + 无刷新筛选/分页增强。
- **B6 题目详情与内容渲染链**：题目详情 DTO + `/api/v1/problems/{id}` 端点 + Markdown/BBCode/MathJax/代码高亮的安全渲染链。

**门禁前提**：2026-11-21 12:14 项目所有者以「采用分支 2」书面签认 ⇒ G2 有条件放行、W2（B5/B6）解锁可开工。该签认**不是性能达标裁定**：绝对 LCP 分支 1 仍 FAIL（gray p75 7592 ms > 2500 ms，03 §8 阈值未改），`A-LCP` 保持启用，生产全量灰度未放行；V5 造数 / 生产只读观测 / 真实灰度窗口 / V4 / P7 仍为生产放量与 W5 终验的独立前置。本轮不改变其中任何一项。

**约束**：四个安装/卸载脚本（`deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`）默认冻结，零改动；灰度开关仍显式全关；不连生产库、不造数、不伪造实测数据。

## 二、范围与关键设计决策

| 决策 | 结论 |
|---|---|
| 页面键 | 沿用 W1 的 `frontend_v2_page_key()` 映射：`problemset`、`problem`。文档逻辑开关名 `frontend_v2.problem_list` / `frontend_v2.problem` 为页面族命名，工程实现按页面键落地 |
| 开关切入方式 | 在 `theme/problem/problemset.php` 与 `theme/problem/problem.php` **首个 PHP 块、任何输出之前** `require_once frontend_v2.php`，命中则 `require *_v2.php; return;`；关闭时旧模板逐字节不变 |
| D1 物理映射 | 逻辑 `/api/v1/problems` → `api/v1/problems.php`；逻辑 `/api/v1/problems/{id}` → `api/v1/problem.php?id=1000`，不新增 nginx rewrite |
| D5 缓存隔离 | 两个新端点均不引入 `cache_start.php`，复用 `submission_v1_send()` / `submission_v1_error()` 统一输出 `application/json; charset=utf-8`、`private, no-store`、`X-Content-Type-Options: nosniff`；灰度命中页由公共壳 `frontend_v2_prepare()` 声明并撤销 `$GLOBALS['cache_file']` |
| 首屏策略（D4） | server-first：筛选栏 / 表格 / 分页 / 空态 / 题面 `<pre>` 全部由 PHP 输出，无 JavaScript、manifest 缺失或挂载失败时仍可读；Vue/TS 只做渐进增强 |
| XSS 边界 | B5 DTO 只返回纯文本 `title` / `source` / `tags`，模板 `htmlspecialchars()`、数据岛 `JSON_HEX_TAG\|AMP\|APOS\|QUOT`；B5/B6 前端只用 `createElement` / `textContent`，题面经 `DOMPurify.sanitize()` → `DOMParser` → `DocumentFragment`，**零 `innerHTML`** |
| 产物预算 | B5/B6 专用 CSS 内联在 PHP 模板；Markdown / MathJax / 高亮 / 复制沿用 `theme` 既有全局脚本，均不进 Vite 产物；入口仅原生 DOM 增强并复用 `telemetry` 共享 chunk |
| PDF 陷阱 | 旧 `theme/problem/problem.php` 的 `statement_pdf=1` 直出位于**模板**首个 PHP 块并 `readfile()` 后 `exit`；`problem_v2.php` 必须在任何输出之前等价复刻，否则 PDF URL 会拿到 HTML |
| 反作弊 | B6 Out 范围明确不改反作弊行为；v2 模板保留 `$OJ_AINO` 下 `hiddenCopy` / `Ctrl+C` 拦截 / `ASYans` 插入逻辑与 `#description` 锚点 |

## 三、所做改动（涉及文件）

### 3.1 新建运行时文件（6）

| 文件 | 作用 |
|---|---|
| `src/web/include/problem_list_dto.php` | B5 纯函数层 + 查库 build。复刻旧入口筛选优先级（`search > title > algorithm > source > resource > all`）、`page_cnt=50`、`LIMIT offset,50`、管理员 / `$OJ_FREE_PRACTICE` / 普通用户三分支隐藏题规则、`MIN(result)>=4` 的 AC/尝试状态、`problem_v1_tags()` 域名拆分、`pass_rate`、`PageMeta` 下限钳制 |
| `src/web/include/problem_dto.php` | B6 纯函数层 + 查库 build。练习/比赛权限、`private='1'` 比赛、`contest_problem.num`、`problem_locked()`、NOIP `stats_masked`；`sections` 的 `description/input/output` 为 markdown 源码、`hint` 经 `bbcode_to_html()` 标记 `html_sanitized`；`samples` / `pdf` / `permissions` / 统一错误结构 |
| `src/web/api/v1/problems.php` | B5 GET 端点，非 GET 返回 400 `INVALID_PARAMETER`，异常返回 500 `INTERNAL_ERROR` |
| `src/web/api/v1/problem.php` | B6 GET 端点（`?id=`），缺参 400、不存在 404 `NOT_FOUND`，复用统一错误层 |
| `src/web/theme/problem/problemset_v2.php` | B5 新版列表模板：题号直达、筛选栏、状态行、表格、空/错/加载态、分页、初始数据岛；内联 320px 响应式 CSS 与 `prefers-reduced-motion` |
| `src/web/theme/problem/problem_v2.php` | B6 新版详情模板：PDF 直出前置分支、DTO 降级、章节目录、sticky 信息栏、样例复制、数据岛、B9 上下文挂载点、全局渲染库引入、反作弊脚本 |

### 3.2 修改运行时文件（4）

| 文件 | 改动 |
|---|---|
| `src/web/theme/problem/problemset.php` | 首个 PHP 块插入 `frontend_v2_enabled('problemset')` 分支 |
| `src/web/theme/problem/problem.php` | 首个 PHP 块（早于 PDF 直出）插入 `frontend_v2_enabled('problem')` 分支 |
| `src/web/frontend/src/app/problemset.ts` | 从 B1 占位重写为原生 DOM 渐进增强：`AbortController` 请求取消、`seq` / `mySeq !== seq` 迟到响应忽略、`pushState`/`popstate` URL 同步、`history.state.ojPlScroll` 滚动恢复、错误态保留旧数据、零 `innerHTML` |
| `src/web/frontend/src/app/problem.ts` | 从 B1 占位重写为内容渲染链：`marked`/`markdown-it` → `DOMPurify` → `DOMParser` → `DocumentFragment` → `SyntaxHighlighter.all()` / `MathJax.typesetPromise()`、样例复制、TOC 高亮、B9 上下文与滚动恢复；`installTelemetry()` 仅在确认挂载容器存在后安装，避免给错误页面伪造 `page_view` |

旧页面入口 `src/web/pages/problem/problemset.php` 与 `src/web/pages/problem/problem.php` **零改动**。

### 3.3 新建验证脚本（3）

| 文件 | 作用 |
|---|---|
| `docs/w0-baseline/scripts/verify-b5.php` | B5 契约单测（独立进程、不连库）：DTO 纯函数、静态断言、默认全关、D5 无 `cache_start.php`、模板不消费 `$view_problemset`。`codeOnly()` / `codeHas()` 剥离注释避免自指误判 |
| `docs/w0-baseline/scripts/verify-b6.php` | B6 契约单测（独立进程、不连库，本地 stub `bbcode_to_html()`）：sections / samples / pdf / permissions、PDF 直出静态核对、零 `innerHTML`、B9 上下文 |
| `docs/w0-baseline/scripts/verify-w2.py` | W2 黑盒验收：T1 全关基线、T2 灰度 problemset、T3 灰度 problem、T4 B5 API、T5 B6 API、T6 PDF 边界与回滚、T7 注入产物内容有效性；`finally` 恢复显式全关配置 |

### 3.4 构建产物、CI 与文档

| 文件 | 改动 |
|---|---|
| `src/web/static/app/manifest.json` | `npm run build` 重新生成（3 入口 + telemetry 共享 chunk） |
| `src/web/static/app/assets/` | 新增 `home-DcSCrfcj.js`、`problemset-BoWuzOkd.js`、`problem-CfeUnbNA.js`、`telemetry-uXaQu1hY.js`、`telemetry-D_9oEcRX.css` |
| `.github/workflows/frontend-ci.yml` | 路径过滤补 9 条 W2 路径（push / pull_request 两处）、PHP 语法清单补 10 个 W2 文件、新增「W2 contract tests (B5/B6) + black-box script syntax」步骤（共 15 steps） |
| `docs/frontend-modernization-batches.md` | §8 表格补 B5/B6 两行 + 追加第七轮 W2 落地回填 |
| `docs/deployment.md` | `/api/v1` 端点表补 2 行 + 「W2 服务端 DTO、新版模板与灰度开关」段落（含 dev 边界） |
| `docs/technology-architecture.md` | 章节标题与分层表补 W2 的 API / DTO / 模板 / 交互增强 |
| `docs/web-php-files.md` | 新增文件清单补 8 行 W2 文件 + 产物校验说明 |
| `README.md` | 补「W2 已落地」条目 |
| `report/2026-11-21/1617-w2-completion.md` | **新增**：本工作报告 |

## 四、验证方式与结果

### 4.1 语法与前端门禁

```
php -l × 10 个 W2 文件                     → 10/10 PASS
npm run typecheck / lint / stylelint /
  format:check / test                     → 全绿（单测 69 PASS）
npm run build                             → 成功，manifest 与 5 个新产物
npm run check:bundle                      → PASS
  初始 JS   raw 78,742 B / gzip 31,327 B
  新增资源 raw 90,110 B / 上限 100,352 B（余量 10,242 B）
```

### 4.2 契约单测（不连库）

```
php docs/w0-baseline/scripts/verify-b5.php → B5 契约测试：PASS 54 / FAIL 0
php docs/w0-baseline/scripts/verify-b6.php → B6 契约测试：PASS 62 / FAIL 0
```

### 4.3 W2 黑盒验收（dev 实例 `127.0.0.1:8080`）

`docs/w0-baseline/scripts/verify-w2.py` → **62 PASS / 0 FAIL**，归档 `docs/w0-baseline/baseline-data/2026-11-21-w2-verification.txt`。

| 组 | 关键结论 |
|---|---|
| T1 | 开关全关时 home / problemset / problem 三页 HTML 与 `pre-b1-html` 基线逐字节一致（归一化 sha 前 12 位相同），无 `/static/app/` 注入、无灰度缓存头 |
| T2 | 灰度 problemset：200、新版模板生效、注入 JS+CSS、`Cache-Control: private, no-store, max-age=0`、6 项无 JS 可读元素齐全、数据岛可解析且字段严格为 `{items, page, contest_context}`、首页/详情页不注入 |
| T3 | 灰度 problem：200、公共壳注入 2 个资源、`private, no-store`、列表页不注入（按页隔离） |
| T4 | `/api/v1/problems.php`：200 `application/json`、`no-store`、`nosniff`、ProblemListDTO / PageMeta 字段、筛选 + `page=2` 回显、无共享缓存标记、POST 400、错误结构含 `request_id` |
| T5 | `/api/v1/problem.php`：404 `NOT_FOUND`（含 `no-store` / `request_id`）、缺参 400、`id<=0` 404、POST 400 |
| T6 | 全关与灰度开两种状态下 PDF URL 均不误输出 v2 详情模板、不伪造 `application/pdf`；回滚后列表页 3 次复测零注入、3 页回到基线 |
| T7 | 注入资源 200 且非空；B5 JS 含 `data-oj-pl-form` / `AbortController` / `pushState` / `popstate`；B6 JS 含 `DOMPurify` / `DOMParser` / `DocumentFragment` / `oj-v2-problem-context`；**B5/B6 注入 JS 零 `innerHTML`**；CSS 含 `.oj-v2` 令牌 |

`frontend_v2.inc.php` 在复跑前后 `cmp` **逐字节一致**（脚本 finally 恢复显式全关配置）。

### 4.4 CI 本地模拟

按新增步骤逐条模拟：PHP 语法 10/10、B5 54 / B6 62、`verify-w2.py` `ast.parse` OK；YAML 共 243 行 / 15 个 `- name` 步骤，W2 相关两项均在位。

## 五、本轮修复的缺陷

1. **`TS18047` nullable 窄化**：`problemset.ts` / `problem.ts` 中 `table` / `pagination` / `app` 等被推断为可能 `null`。不用 `!` 断言，改为绑定非 nullable 常量（`tableNode` / `tbodyNode` / `statusNode` / `paginationNode` / `root`）后再在嵌套函数中引用。
2. **`format:check` 失败**：只对两个本轮改动文件执行 `npx prettier --write`，未触碰 W1 已归档资产。
3. **契约测试静态断言自指误判**：`verify-b5.php` / `verify-b6.php` 的 `fileHas()` 把注释里的「不引入 cache_start.php」「绝不 innerHTML」也算成代码命中，导致初跑 2 / 4 条 FAIL。新增 `codeOnly()` 剥离 `/* */`、`//`、`#` 注释与 `codeHas()`，并把 `cache_start.php` 检查收紧为 `require|include` 语句正则。
4. **`??` 优先级隐患**：B6 模板 `($MSG_THIS_CONTEST . $MSG_SUBMIT_RECORD ?? '本场提交记录')` 改为逐项兜底 `($MSG_THIS_CONTEST ?? '本场') . ($MSG_SUBMIT_RECORD ?? '提交记录')`。
5. **`verify-w2.py` T7 初稿的 minify 误判（本轮收尾发现）**：Vite 生产构建会重命名局部标识符，产物中 `mySeq` / `sanitizedFragment` 均为 0 命中；且 `innerHTML` 在 home / Vue runtime chunk 中有 7 处框架内部使用。已改为只断言稳定的字符串字面量与浏览器全局 API 名，并按 `problemset-` / `problem-` 文件名分 chunk 检查 `innerHTML`——W1 的 home chunk 按页隔离不注入列表/详情页，不纳入该断言。修正后 T7 全 PASS。
6. **`Edit` 首块定位歧义**：`theme/problem/problem.php` 中 `if($pr_flag){` 出现 2 次，改用包含 `$show_title="P$id - ...` 的更长上下文精确插入，避免误改后文。

## 六、遗留问题与后续建议

### 6.1 dev 边界（如实登记，不伪造）

dev 的 `problem` 表为空（V5 造数受阻）：`/api/v1/problems.php` 实测 `items=[] / total=0`；`/api/v1/problem.php?id=1000` 返回 404；`problem.php?id=1000` 在入口层即由 `theme/error.php` 结束（PDF URL 同样返回 `text/html` 错误页）。因此以下**真实 HTTP 实测顺延**，目前由 `verify-b5.php` / `verify-b6.php` 纯函数契约单测与模板静态核对覆盖：

- B6 新版详情模板首屏、PDF 权限与懒加载；
- 恶意 Markdown / BBCode 样本、公式快照、代码高亮、题面相对图片；
- 私有题 / 比赛题权限、NOIP 统计隐藏、管理员内联编辑行为；
- 真实数据行的筛选 / 分页 / 隐藏题规则回归、320px 与 XSS 浏览器级回归。

### 6.2 登记未修的实现观察（改代码需另行授权）

1. `problemset_v2.php` 在模板内再次调用 `problem_v1_build_list()`，与旧入口已执行的列表 SQL 存在**重复查询点**；后续评估复用 `$result` 或调整注入方式。
2. `problem_v1_build_problem()` 比赛模式额外查询 `end_time` 以计算 `contest_is_over`（旧入口只选 `langmask,private,defunct`）；需确认与旧权限语义等价且不引入额外可见字段。
3. `problem_dto.php` 的 `require_once` 链在真实造数环境需再验证无重复定义 / 加载问题。
4. `src/web/static/app/assets/` 中未被 manifest 引用的历史产物（W1 第四轮已登记「不清理」）继续保留，归 B11 引用核查候选。

### 6.3 版本控制与冻结约束

- 本轮**未执行任何 git 写操作**：W2 新增/修改的运行时文件、产物、验证脚本与文档均尚未纳入版本控制，待项目所有者授权后按白名单入库（不要 `git add -A`：工作区仍混有 `install.sh` 的历史 `M` 与回收站目录）。
- 四个安装/卸载脚本零改动；`install.sh` 的 `M` 为冻结前历史状态，未触碰、未暂存、未回滚。
- 灰度开关仍显式全关；未修改数据库、判题数据、冻结阈值、签认 JSON 与任何归档事实源；未 push、未改分支历史。

### 6.4 门禁状态不变

G1 / G2 全部签认结论、W2 解锁、**绝对 LCP 分支 1 仍 FAIL**（7592 ms > 2500 ms，阈值未改）、`A-LCP` 保持启用不静默不调参、L11 治理 P0–P2 零落盘、**生产全量灰度未放行**（V5 / 生产只读观测 / 真实灰度窗口 / V4 / P7 仍为独立前置）。本批「已归档」是批次交付状态，不等于 §5 每条验收标准 100% 闭环，也不得解释为性能达标或生产可全量放量。

## 七、结论

B5 / B6 的实现、自验、黑盒验收、证据归档、CI 扩展、台账回填与文档同步已收尾。全部实测结果为 **62 PASS / 0 FAIL（黑盒）+ 54 / 62 PASS（契约）+ 前端门禁全绿 + 产物预算 PASS**，开关全关路径与 W0 基线零差异。上述 dev 边界与实现观察如实登记、不伪造、不擅自扩大授权范围。
