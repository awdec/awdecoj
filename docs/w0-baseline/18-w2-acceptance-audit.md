# 18 · W2 验收标准逐项审查与完善记录（B5 / B6）

> 日期：2026-11-21（W2 落地收尾后的独立审查轮，17:49）
> 触发：项目所有者「继续完善」——延续 [17 · W1 验收标准逐项审查](17-w1-acceptance-audit.md) 的独立审查风格，对 W2（B5/B6）做验收标准逐项对照与实现审查；**不含**重新签认门禁、修改冻结阈值、放行生产或更新安装/卸载脚本。
> 定位：把 [分批落地计划 §5](../frontend-modernization-batches.md) 中 B5 / B6 的 **8 条验收标准**与已归档证据逐条对齐，登记证据强度与未闭环子项；对 [W2 落地工作报告](../../report/2026-11-21/1617-w2-completion.md) §六 登记的 **3 项实现观察**给出判定，并记录审查中新增发现与可安全闭环的修复。
> 上游：[§5 B5/B6 验收标准](../frontend-modernization-batches.md) · [05 · API v1 OpenAPI](05-api-v1-openapi.yaml) · [11 · 评审签认记录](11-review-signoff.md)（G2 分支 2） · [16 · L11 整改项](16-l11-remediation.md) · [17 · W1 审查记录](17-w1-acceptance-audit.md)
> 事实源：[`2026-11-21-w2-verification.txt`](baseline-data/2026-11-21-w2-verification.txt)、[`verify-b5.php`](scripts/verify-b5.php) / [`verify-b6.php`](scripts/verify-b6.php) / [`verify-w2.py`](scripts/verify-w2.py)、PHP / TS 运行时源码、dev HTTP 实测。

---

## 1. 审查结论（先读）

1. **W2 的代码交付、自验、黑盒归档、台账、文档与工作报告已完成且可复现**。本轮复跑：B5 契约 **54 PASS / 0 FAIL**、B6 契约 **64 PASS / 0 FAIL**（新增 2 条断言）、黑盒 **62 PASS / 0 FAIL**、产物预算 **PASS**、10 个 W2 PHP 文件 `php -l` 全绿。
2. **「已归档」是批次交付状态，不等于 §5 每条验收标准 100% 闭环**。8 条中 **3 条 PASS、5 条「部分」**（证据存在，但未覆盖该条文字的全部要求，或为静态 / 契约 / dev 预演口径）。此前全库没有一份文档把 W2 验收标准逐条映射到证据与判定，本文件补齐这一可复核性缺口。「部分」**不等于失败**，也不改变批次归档与门禁状态。
3. **未闭环子项全部有明确归属**：dev 空题库（V5 造数受阻）导致的真实浏览器 / HTTP 实测顺延 **W5 终验**；本轮新发现的「API 端点比赛模式权限差异」登记为 **W5 终验 / 生产全量灰度放量的独立前置**；B5/B6 重复查询登记为 W1 开关范式固有取舍。**G2 仍为「分支 2 有条件放行」、W2 已解锁、绝对 LCP 仍 FAIL、`A-LCP` 仍启用、生产全量灰度仍未放行**，本轮不改变任何门禁裁定。
4. 本轮**仅改 4 个文件**（1 个运行时模板、1 个契约脚本、2 处注释精确化），**未改**前端 TS 源码 / Vite 产物 / manifest、数据库、判题数据、灰度开关（仍显式全关）、四个安装/卸载脚本（继续冻结）、冻结阈值、既有书面签认结论；**未执行任何 git 写操作**、未 push。
5. 三项实现观察判定：**① 重复查询 = 设计取舍非缺陷（不改）**；**② `contest_is_over` 数学等价，但发现 API 端点比赛模式权限弱于页面入口（登记为 W5 前置 + 注释精确化）**；**③ `require_once` 共加载链无缺陷（补契约断言闭环）**。另有 5 项新发现，其中 **1 项可安全闭环并已修复**（首屏 `html_sanitized` 去标签）。

---

## 2. 复跑与证据保护

审查以「真实复跑 + 只读重算」核对交付声明，并**先备份再复跑、逐字节比对、必要时还原**，避免审查动作本身污染已归档证据。

| 复跑项 | 结果 | 归档影响 |
|---|---|---|
| `php -l` × 10 个 W2 PHP 文件 | **10/10 通过** | 只读 |
| `verify-b5.php`（不连库） | **54 PASS / 0 FAIL** | 只读 stdout |
| `verify-b6.php`（不连库） | **64 PASS / 0 FAIL**（原 62 + 新增 2 条） | 只读 stdout |
| `verify-w2.py`（dev 在线） | **exit 0；62 PASS / 0 FAIL** | 见下「归档差异（已还原）」 |
| `frontend_v2.inc.php` 复跑前后 | **逐字节一致**（脚本 `finally` 恢复）；当前仍 `'enabled' => false, 'pages' => []` | 只读核对 |
| `npm run check:bundle` | 初始 JS **raw 78,742 B / gzip 31,327 B**；新增资源 **raw 90,110 B ≤ 100,352 B** | 只读；前端源码零改动、产物未重建 |
| `verify-w2.py` `ast.parse` | **syntax OK** | 只读 |
| 首屏去标签探针（不连库） | `FIRST_SCREEN` 纯文本、`NO_ANGLE_LITERAL=true`、`ESCAPED` 仍安全 | 只读 stdout |
| `deploy.sh` / `uninstall.sh` / `uninstall-full.sh` | `git diff --stat` 为空（零改动） | 只读 |

**黑盒复跑的归档差异（已还原）**：复跑后 `2026-11-21-w2-verification.txt` 与原件相差 3 行 ——

- `T1 home ... bytes=13155 → 13154`、`T1 problemset ... bytes=14358 → 14357`：`<!-- cached -->` 类缓存标记长度差异，**归一化 sha256 不变**（`493e2984f0bd` / `a78e6c24c499`），T1 零差异判定不受影响；与 [17 号文档 §2](17-w1-acceptance-audit.md) 记录的 W1 同类漂移完全一致。
- `T7 ... problemset-BoWuzOkd.js` 行序 58 → 59：注入资源枚举顺序不稳定，`bytes=6380` 不变，不影响判定。

**与本轮 B6 模板改动无关**。按证据保护规则已**还原原始归档**，复跑结论（62 PASS / 0 FAIL）登记于本文件，不覆盖证据。

---

## 3. §5 验收标准逐项核对矩阵

判定分三档：**PASS**（有直接证据覆盖该条要求）／**部分**（有证据，但未覆盖全部文字要求，或为静态 / 契约 / dev 预演口径）／**未完成**（明确缺证据）。「部分」**不等于失败**，也不改变批次归档与门禁状态。

### 3.1 B5 · 题目列表（4 条）

| # | §5 验收标准（摘要） | 证据 | 判定 | 未覆盖部分与归属 |
|---|---|---|---|---|
| B5-1 | 筛选、分页、深链、前进后退、刷新、滚动恢复与比赛上下文不回归 | 服务端：[`verify-b5.php`](scripts/verify-b5.php) 54 条（filters 互斥优先级 / `permission_clause` 三分支 / tags / `page_meta` / 字段白名单）+ 黑盒 T4（筛选 + 分页 200、`page` 下限钳制与回显）；前端：[`verify-b6.php`](scripts/verify-b6.php) 静态断言 `AbortController` / `mySeq !== seq` / `pushState` / `popstate` / `history.state` 滚动恢复；T2 灰度首屏挂载点 + 初始数据岛 | **部分** | dev `problem` 表为空（V5 造数受阻），**真实数据行下的筛选 / 分页 / 深链 / 前进后退 / 刷新 / 滚动恢复 / 比赛上下文浏览器级回归未做**。静态与契约层覆盖，真实交互顺延 **V5 造数 + W5 终验** |
| B5-2 | 搜索/分页/隐藏题规则的服务端行为与基线一致；权限矩阵通过 | `problem_v1_filters()` 逐项对齐 `pages/problem/problemset.php:73-101`；`problem_v1_permission_clause()` 对齐 `:127-140` 三分支；`problem_v1_build_list()` 复刻 `:149-177` SQL 分发（含 `SET sort_buffer_size`、`mysql_query_cache` 默认分支）与 `:109-118` `solution` 统计；`verify-b5.php` 三分支 + `$now` 注入断言 | **PASS**（服务端语义层） | 权限矩阵为**纯函数单测级**，真实 DB 四角色（管理员 / 自由练习 / 普通 / 比赛期）矩阵未跑，顺延 **V5 造数**。注意旧入口零改动、DTO 独立复刻，见 §4.1 |
| B5-3 | XSS 回归（标题、标签、来源字段）通过；移动端 320px 可用 | DTO 纯文本白名单（`title` 原样返回、**不返回** `$view_problemset` 拼好 HTML）；模板 `htmlspecialchars` + 数据岛 `JSON_HEX_TAG/AMP/APOS/QUOT`；前端 `createElement` / `textContent` 零 `innerHTML`（T7 按 `problemset-` / `problem-` 分 chunk 断言）；模板 `@media (width <= 360px)` + `data-label` 移动卡片 | **部分** | 证据为**静态 / 契约级**；真实浏览器 XSS 注入样本（`<script>` 标题、`onerror` 标签、`javascript:` 来源）与 320px 真机 / 视口渲染未做，顺延 **W5 终验视觉回归** |
| B5-4 | `frontend_v2.problem_list` 关闭后旧列表与 `?ajax` 行为完全不变 | 黑盒 T1 `problemset` 归一化 sha256 `a78e6c24c499` 与 [`pre-b1-html/problemset.html`](baseline-data/pre-b1-html/problemset.html) 逐字节一致；T6 三次复测零注入 + 3 页回基线；`pages/problem/problemset.php` 零改动；旧模板仅首块插入开关分支（`verify-b5.php:156-159`）；`?ajax` 两分支历史空操作（`:278-282` 都 require 同一模板）原样保留 | **PASS** | — |

### 3.2 B6 · 题目详情与内容渲染链（4 条）

| # | §5 验收标准（摘要） | 证据 | 判定 | 未覆盖部分与归属 |
|---|---|---|---|---|
| B6-1 | 恶意 Markdown/BBCode 样本、公式快照、代码高亮、题面相对图片、PDF 权限与懒加载全部通过 | PDF 直出分支 `problem_v2.php:22-37` 与旧 `theme/problem/problem.php:16-28` **逐项等价**（路径 / `Content-Type` / `Content-Disposition` / `Content-Length` / `is_file` 比 `file_exists` 更严格 / 404 兜底 / 练习与比赛模式 `$id` 来源）；`loading="lazy"` iframe；消毒链 `DOMPurify → DOMParser → DocumentFragment` + `htmlFragment` 二次消毒；服务端 `RemoveXSS()`（`include/bbcode.php:417`）；T6 两种开关下 PDF URL 均不误输出 v2 模板、不伪造 `application/pdf` | **部分** | dev 空题库，`problem.php?id=1000` 在入口层即由 `theme/error.php` 结束 → **恶意样本库、公式快照、代码高亮、题面相对图片、PDF 权限与懒加载的真实 HTTP / 浏览器实测全部顺延**（W2 报告已登记的 dev 边界）。静态 + 契约覆盖，**不伪造** |
| B6-2 | 私有题、比赛题权限、NOIP 统计隐藏、管理员内联编辑行为与基线一致 | 练习模式隐藏规则（含 `private='1'` 比赛）对齐 `pages/problem/problem.php:44-48`；比赛模式 SQL 条件对齐 `:61-63` + `c{cid}` session 校验；NOIP `stats_masked` 对齐 `:150-168`（`problem_locked(id,28)` 由端点 `my_func.inc.php` 加载）；hint 掩码逐项兜底；管理员内联编辑为 B6 **Out**（保留旧路径，DTO 仅提供 `can_edit_inline` / `can_view_source`）；`verify-b6.php` 64 条 | **部分** | **本轮新发现**：API 端点 `/api/v1/problem.php` 不经 `pages/problem/problem.php`，因此**不执行 `include/contest-check.php`** 的 subnet / 密码 / 未开始 / 个人限时赛把关（§4.2）。真实 DB 权限矩阵、内联编辑旧路径浏览器回归亦顺延 |
| B6-3 | MathJax 渲染前后预留空间，无明显 CLS；正文不做逐段滚动动画 | 模板内联 CSS 无逐段滚动动画 / 视差；`.oj-pd-raw` 首屏纯文本占位；MathJax 仅 `OJ_MATHJAX` 开启时按需加载；TOC 高亮只加 class 不改锚点行为 | **部分** | 真实 CLS 测量（需真实题面 + 浏览器 + 公式快照）未做；顺延 **W5 终验 / B11 全量视觉回归** |
| B6-4 | `frontend_v2.problem` 关闭后旧详情页（含 `api/problem-ajax.php?pid=` 创建者信息加载）完全不变 | 黑盒 T1 `problem` 归一化 sha256 `9b295bbedef1` 与基线逐字节一致；T6 回滚复测；旧模板首块仅插开关分支；`verify-b6.php:196-197` 断言旧 PDF 分支与 `bbcode_to_html($row['hint'])` 逐字节保留；`pages/problem/problem.php` 与 `api/problem-ajax.php` 零改动 | **PASS** | — |

**汇总：3 PASS / 5 部分 / 0 未完成。**

---

## 4. 三项实现观察的判定（W2 报告 §六）

### 4.1 观察 ① B5/B6 重复查询 —— 设计取舍，非功能缺陷

**本轮重新读取源码确认的事实**：

- `pages/problem/problemset.php:149-177` 已执行 `SET sort_buffer_size` + count SQL + 列表 SQL + `solution` 统计（`pdo_query` 或 `mysql_query_cache`），并构建 `$view_problemset`（`:188-270`），随后 `require theme/problem/problemset.php`（`:278-282`）。
- 开关命中 → `theme/problem/problemset.php` 首块 `require problemset_v2.php` → `problemset_v2.php:21` 再次调用 `problem_v1_build_list()`，执行同 4 类查询（`problem_list_dto.php:222-249`）。
- B6 同理：`pages/problem/problem.php:36-54 / 150-179` 已执行主查询、`used_in_contests`、NOIP、`problem_locked`、文件提交名；`problem_v2.php:46` 再调 `problem_v1_build_problem()` 查主行、比赛 `contest`、NOIP、`privilege`（`problem_dto.php:216-327`）。

**判定：不是功能缺陷，是 W1 确立的「旧入口零改动 → 模板层切换」范式的固有代价**。两类查询返回同一份数据的不同表示（旧 `$view_problemset` 是拼好的 HTML 行；新 DTO 是纯文本字段），无法直接复用。消除重复需改旧入口或在入口层增加 DTO 早出分支，而这直接冲突于 **B5-4 / B6-4「关闭开关旧页面完全不变」**与 W0「旧入口零改动」硬约束。

**处置：本轮不改代码**，登记为已知取舍；若未来灰度期重复查询成为性能瓶颈，须由项目所有者**单独授权**、在旧入口层增加受控 DTO 早出分支并重跑 T1 零差异基线。

### 4.2 观察 ② `contest_is_over` 等价性 —— 数学等价，但发现端点权限差异

**等价性核对**：

- 旧 `include/contest-check.php:82`：`$end_time = strtotime($row['end_time'])`；`if ($unixnow > $end_time) $contest_is_over = true; else $contest_is_over = false;`
- 新 `problem_dto.php:283`：`$endTime !== '' && strtotime($endTime) !== false && strtotime($endTime) < time()`
- `$unixnow > $end_time` ≡ `strtotime($endTime) < time()`（同一严格不等式）。`strtotime` 失败时旧逻辑 `$unixnow > false` → `true`（比赛被判为结束），新逻辑 → `false`（不认定为结束），**新逻辑更保守，属防御性差异而非回归**。
- `contest_is_over` 在 `problem_v1_problem_dto()` 第 178 行仅作为 ProblemDTO 扩展布尔字段输出，**不参与任何权限判定**；页面路径的权限把关由入口层 `contest-check.php` 在开关命中**之前**完成（不合格直接 `require theme/error.php; exit`）。

**本轮新发现（实质差异）**：`api/v1/problem.php` 不经过 `pages/problem/problem.php`，因此**不执行 `contest-check.php`**。该文件的把关范围包括 `in_subnet_of_contest()` 子网限制（`:44`）、`$_POST['password']` / `privilege` 私人比赛密码与邀请（`:57-73`）、`$unixnow < $start_time` 未开始拦截（`:86-97`）、个人限时赛 `loginlog` 检查（`:101-135`）。DTO 的比赛模式只复刻了 `defunct='N' AND start_time<='$now' AND ('$now'<end_time or private='N')`（`problem_dto.php:242`）、`private` + `c{cid}` session 校验（`:259-267`）与 privileged 覆盖。即**只读 API 端点在比赛模式的权限弱于页面入口**。

**处置**：

- **本轮不改行为**：补齐需决定 API 是否应与页面入口完全同权、是否引入 session 密码验证、是否复用 `contest-check.php`（其 `exit` + `theme/error.php` HTML 输出会破坏 JSON 契约），属架构决策且触及 B6-2 验收标准，**不在「可安全闭环」范围**。
- **已做**：把 `api/v1/problem.php` 与 `problem_dto.php` 中「严格复刻」的措辞改为精确表述，明确该差异并指向本文件；**登记为 W5 终验 / 生产全量灰度放量的独立前置**（与 V4 / V5 / P7 并列，不由本轮或 W2 归档免除）。

### 4.3 观察 ③ `require_once` 共加载链 —— 无缺陷，已补断言闭环

**事实**：`problem_dto.php:18` `require_once __DIR__ . '/problem_list_dto.php';`；端点 `api/v1/problem.php:14-21` 与模板 `problem_v2.php:39`、`problemset_v2.php:13` 各自 require。旧入口未加载任何 W2 DTO 文件，无循环、无同名函数；`require_once` 本身防重复定义。`verify-b6.php` 原 62 条已在独立进程验证 `problem_dto.php` 全部纯函数可用。

**处置**：补 1 条契约断言（`verify-b6.php` §0），在同一进程验证 `problem_v1_build_list` / `problem_v1_build_problem` / `problem_v1_list_dto` / `problem_v1_problem_dto` 四个函数共存且无重复定义。B6 契约由 **62 → 64 PASS / 0 FAIL**，观察闭环。

---

## 5. 审查中的其他发现与处置

| # | 发现 | 判定 | 处置 |
|---|---|---|---|
| F1 | `problem_v1_detail_context()` 的 `noip_keyword` 默认 `'noip'`（`problem_dto.php:35`），而旧入口 `pages/problem/problem.php:151` 为 `isset($OJ_NOIP_KEYWORD) && $OJ_NOIP_KEYWORD`（未配置则不查） | **非缺陷** | `db_info.inc.php.example:68` 默认 `static $OJ_NOIP_KEYWORD = 'noip'`，标准部署下与旧入口等价；且 `home_dto.php:185`、`submission_dto.php:79` 均用 `?? 'noip'`，属 W1 既有 DTO 惯例。仅当变量被完全移除时才有差异，而 W1 DTO 同样如此。**不改** |
| F2 | 首屏所有 sections 统一 `htmlspecialchars` 纯文本，`hint` 经 `bbcode_to_html()` 后含 `<p>` / `<div class="md">` / `<br>`，无 JS 时用户看到 HTML 字面量 | **可安全闭环的可用性缺陷** | **已修复**（§6-1）：对 `format=html_sanitized` 首屏 `strip_tags` 去标签后再转义；前端增强仍从数据岛取原始内容经 DOMPurify 注入（`problem.ts:124-139` 的 `contentByKey` **不依赖** `<pre>` 的 textContent）。探针验证 `NO_ANGLE_LITERAL=true` |
| F3 | 旧入口 `pages/problem/problem.php:36` 查 `$used_in_contests`，仅在 `count($result)!=1` 时于错误页展示「题目被用于哪些比赛」；DTO 统一 JSON 错误不含该信息 | 错误页信息降级，非权限差异 | 登记可接受，**不改**（JSON 契约不承载 HTML 错误页） |
| F4 | 比赛模式 `$result` 为空且通过 `:67` 例外时，旧入口访问 `$result[0]` 会产生 warning；DTO `:245-249` 显式判空 | 旧入口自身边缘缺陷；DTO 更健壮 | 登记为防御性改进，**非回归** |
| F5 | `api/v1/problems.php` 未 require `const.inc.php` / `my_func.inc.php` / `setlang.php` | 无缺陷 | `problem_v1_build_list()` 仅依赖 `pdo_query` / `mysql_query_cache` / `date` / `$_SESSION` / `$OJ_NAME`；dev HTTP 实测 200 JSON 已覆盖，**不改** |

---

## 6. 本轮修复清单（可安全闭环项）

| # | 文件 | 改动 | 风险边界 |
|---|---|---|---|
| 1 | `src/web/theme/problem/problem_v2.php` | sections 首屏：对 `format=html_sanitized` 用 `trim(strip_tags(str_replace(['<br>','<br/>','<br />','</p>','</div>'], "\n", $content)))` 后再经 `$e()` 输出；其他 format 保持原样 | 零 XSS（仍经 `htmlspecialchars`）、零契约破坏（`data-oj-pd-raw` / `data-format=` 不变）、零前端改动、零产物改动 |
| 2 | `docs/w0-baseline/scripts/verify-b6.php` | §0 新增 1 条共加载链断言；§4 新增 1 条 `strip_tags(` 静态断言 | 纯静态 / 不连库；62 → 64 PASS |
| 3 | `src/web/api/v1/problem.php` | 头注释「严格复刻」→「主体权限 / 隐藏规则复刻」，补 `contest-check.php` 差异说明与 W5 前置指向 | **仅注释**，零行为改动 |
| 4 | `src/web/include/problem_dto.php` | 头注释与 `problem_v1_build_problem()` 注释同步精确化 | **仅注释**，零行为改动 |

**明确未改**：前端 TS 源码 / Vite 产物 / `manifest.json` / `check-bundle.mjs`、`pages/problem/*` 两个旧入口、`api/problem-ajax.php`、旧模板 `theme/problem/problem.php` 与 `problemset.php` 开关分支之后的任何字节、四个安装/卸载脚本、`install.sh` 历史 `M`、灰度开关（`frontend_v2.inc.php` 仍显式全关）、任何门禁阈值与书面签认结论。

---

## 7. 未闭环子项归属（不改变 W2 归档与 G2 签认）

| 子项 | 归属 | 说明 |
|---|---|---|
| 真实浏览器：筛选 / 分页 / 深链 / 前进后退 / 刷新 / 滚动恢复 / 比赛上下文 | **V5 造数 + W5 终验** | dev `problem` 表为空 |
| 真实 DB 权限矩阵（B5 四角色 / B6 私有·比赛·NOIP） | **V5 造数 + W5 终验** | 当前为纯函数契约级 |
| XSS 注入样本、320px 真机、恶意 Markdown/BBCode、公式快照、代码高亮、题面相对图片 | **W5 终验 / B11 全量视觉回归** | 当前为静态 / 契约级 |
| PDF 权限与懒加载真实 HTTP 实测 | **V5 造数 + W5 终验** | T6 仅覆盖「不误输出 v2 / 不伪造 `application/pdf`」 |
| 真实 CLS / MathJax 前后布局 | **W5 终验** | 需真实题面 + 浏览器 |
| **API 端点比赛模式未过 `contest-check.php`（subnet / 密码 / 未开始 / 限时赛）** | **W5 终验 / 生产全量灰度放量独立前置（本轮新增）** | 需架构决策，不在可安全闭环范围 |
| B5/B6 重复查询 | 已知设计取舍；如成瓶颈须**单独授权** | 触及「旧入口零改动」硬约束 |
| 绝对 LCP p75 7592 ms > 2500 ms、`A-LCP`、生产全量灰度 | **B11 退场 Semantic UI 后复核 / 生产放量与 W5 终验** | 12:14 分支 2 签认不覆盖，**不洗白** |

---

## 8. 门禁状态（本轮不变）

- **G2**：2026-11-21 12:14 项目所有者书面裁定「采用分支 2」**有条件放行**（[`11-review-signoff.md`](11-review-signoff.md) §9、[`16-l11-remediation.md`](16-l11-remediation.md) §6.1、机器可读 `baseline-data/2026-11-21-g2-branch2-signoff.json`，`agent_self_approval=false`）；W2（B5/B6）已解锁并落地。
- **绝对 LCP 仍 FAIL**（gray p75 7592 ms > 2500 ms），03 §8 阈值一字未改；`A-LCP` 保持启用、不静默不调参。
- **生产全量灰度未放行**：V5 造数、生产只读观测 p75、真实灰度窗口、V4 301 实测与 P7 补丁灰度为独立前置，不免除、不伪造、不视为已测；**本轮新增的「API 端点比赛模式权限差异」并入该前置集合**。
- 四个安装/卸载脚本继续冻结；`install.sh` 历史 `M` 未触碰、未回滚、未纳入任何提交。
- 本轮**未执行任何 git 写操作**（未 `git add` / 未提交 / 未 push / 未改分支历史）。

---

## 9. 结论

W2（B5/B6）的 8 条验收标准已首次逐项映射到证据与判定：**3 PASS / 5 部分 / 0 未完成**。三项实现观察全部给出判定（1 项设计取舍不改、1 项登记为 W5 前置并修正注释、1 项补断言闭环），新增 5 项发现中 1 项可安全闭环已修复。全部复跑结果 **B5 54 / B6 64 / 黑盒 62 / 产物预算 PASS / 10 文件 `php -l` 全绿**，开关全关路径零变化，证据归档按保护规则还原为原件。「已归档」**不扩大解释**为「每条标准 100% 闭环」或「生产可全量放量」；G2 分支 2 签认、绝对 LCP FAIL 与生产未放行状态一律不变。

---

## 10. 后续完善与真实 Chromium 浏览器验收收口（21:46 补充）

在 17:49 审查轮之后，围绕「预算口径一致性 + 交互/样式细节 + 比赛模式权限缺口 + 真实 Chromium 浏览器验收」进行了补充修复并由宿主机跑完完整门禁：

### 10.1 新增修复与架构收敛

1. **产物预算口径统一与瘦身（101,037 B → 91,978 B）**：
   - 修复 [`check-bundle.mjs`](../../src/web/frontend/scripts/check-bundle.mjs) 的 `collect()` 递归逻辑，补齐 `imports` 链上共享 JS chunk 本身 `node.file`（`_telemetry-*.js`）与 `assets`，消除此前漏算共享 chunk 导致 `g2-relative-check.py` `[C]` 段误超限（101,037 B > 100,352 B）的 CI 隐患。
   - [`vite.config.ts`](../../src/web/frontend/vite.config.ts) 改为函数式配置，仅在 `command === 'build'` 时注入 `define: { __VUE_OPTIONS_API__: false }` 并设定 `build.target: 'es2022'`；[`home.css`](../../src/web/frontend/src/features/home/home.css) 移除 `tokens.css` 已定义的冗余 fallback。重新构建后 6 个产物 raw 合计 **91,978 B ≤ 100,352 B**（余量 8,374 B），初始 JS gzip **32,119 B**。
2. **B5 交互与 320px 样式闭环**：
   - [`problemset.ts`](../../src/web/frontend/src/app/problemset.ts) 修复 `pushState` 前未用 `replaceState` 将 `window.scrollY` 写回当前历史条目的缺陷；补充 `syncForm()` 使 `clear` / `emptyClear` / `popstate` 同步表单输入框；接入 `show_tag` 显隐复选框与 `localStorage` 持久化。
   - [`problemset_v2.php`](../../src/web/theme/problem/problemset_v2.php) 补齐 `.oj-problemset, .oj-problemset * { box-sizing: border-box }` 与移动端单元格/标签的 `overflow-wrap: anywhere` / `word-break: break-word`（解决 Chromium 实测 `scrollWidth=349 > 320` 的真实横向溢出）。
3. **B6 比赛模式权限与按钮对齐**：
   - [`problem_dto.php`](../../src/web/include/problem_dto.php) 修复比赛模式下 `$contestRows === []` 时在 `$OJ_FREE_PRACTICE` 或 `c{cid}` 会话下的 fail-open 漏洞（统一 404）；并在确认比赛存在后补齐 `in_subnet_of_contest()` 子网校验（防比赛不存在时返回 `null` 误报 403）、`privilege` 表 `c{cid}` 邀请查询、个人限时赛 `loginlog` 只读到期校验（403 `FORBIDDEN`，不产生写副作用）。`api/v1/problem.php` 补充 `curl.php` 依赖并精确化注释。
   - [`problem_v2.php`](../../src/web/theme/problem/problem_v2.php) 比赛模式下补齐 `can_view_source`「全局提交记录」按钮，并将「本场提交记录」的 `problem_id` 参数从整数改为 `urlencode($pidLabel)`。

### 10.2 真实复跑与 Chromium 浏览器证据

| 验证项 | 结果 | 归档 / 说明 |
|---|---|---|
| `verify-b5.php` / `verify-b6.php` | **57 PASS / 0 FAIL** · **67 PASS / 0 FAIL** | 不连库纯函数 + 静态断言 |
| 前端全门禁 + 构建 + 预算 | `typecheck` / `lint` / `stylelint` / `format:check` / `test`（**69 PASS**）/ `build` / `check:bundle` **全绿** | 新增资源 **91,978 B ≤ 100,352 B** |
| `verify-w1.py` / `verify-w2.py` | **56 PASS / 0 FAIL** · **62 PASS / 0 FAIL** | `2026-11-21-w1-verification.txt` / `2026-11-21-w2-verification.txt` |
| `g2-relative-check.py` | **`[C]` 产物预算 PASS**（91,978 B），**G2 放行（分支 2）** | `2026-11-21-w1-g2-relative.txt` |
| `verify-w2-browser.mjs`（真实 Chromium） | **28 PASS / 0 FAIL**（`pageerror=0`、`innerHTML=0`） | [`2026-11-21-w2-browser-verification.txt`](baseline-data/2026-11-21-w2-browser-verification.txt)；受控 mock DTO + 真实 Vite 产物 + `theme` 全局脚本 |

### 10.3 对 §3 矩阵与 §7 未闭环归属的精确更新

- **B5-1 / B5-3 / B6-1 / B6-3 浏览器级缺口收敛**：受控 mock DTO + `/snap/bin/chromium` 下已完成**筛选/分页/深链刷新/`goBack` 真实滚动恢复/`clear` 表单同步/`show_tag` 持久化/`AbortController` 并发取消、320px 零横向溢出（B5 `scrollWidth=320`、B6 `scrollWidth=320`）、恶意 XSS 与 Markdown/BBCode 样本经 `marked` → `DOMPurify` → `DOMParser` → `DocumentFragment` 注入、`SyntaxHighlighter.all()`、相对图片、`loading="lazy"` PDF iframe 视口外不加载且滚入后触发、B9 `sessionStorage` 上下文写入、MathJax 就绪 `CLS=0.0000`** 的真实浏览器验证。
- **B6-2 口径更新**：API 端点已补齐子网 / `privilege` `c{cid}` / 限时赛只读到期 / `$contestRows === []` fail-closed；仅「POST 比赛密码表单提交与首次进入限时赛 `loginlog` 打卡」仍由页面入口 `contest-check.php` 承担（按设计保留给页面入口）。
- **仍顺延 V5 造数 / W5 终验 / B11 的项目（不伪造）**：**真实数据库**题目数据下的列表/详情端到端回归、四角色真实 DB 权限矩阵、真实题面公式快照与真实 PDF 文件 HTTP 权限校验、以及 B11 退场 Semantic UI 后的绝对 LCP 复核与生产全量灰度前置。**整体门禁状态（G2 分支 2 有条件放行 / 绝对 LCP FAIL / 生产未放行）保持不变。**
