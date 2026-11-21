# 工作报告 · W2（B5 / B6）独立审查与完善（2026-11-21 17:49）

## 一、任务目标

项目所有者「继续完善」触发：延续 [17 · W1 验收标准逐项审查](../docs/w0-baseline/17-w1-acceptance-audit.md) 的独立审查风格，对已落地的 W2（B5 题目列表 / B6 题目详情与内容渲染链）做**验收标准逐项对照 + 实现审查**，并修复其中**可安全闭环**的缺陷。不改变任何门禁裁定、不放行生产、不更新冻结脚本。

审查对象为 [分批落地计划 §5](../docs/frontend-modernization-batches.md) 中 B5 / B6 的 8 条验收标准，以及 [W2 落地报告](1617-w2-completion.md) §六 登记的 3 项实现观察。

## 二、范围与边界

- **做**：逐条映射证据与判定；核实重复查询、`contest_is_over` 语义、`require_once` 加载链；补契约断言；修正注释中「严格复刻」的过度声称；修复首屏可读性缺陷。
- **不做 / 未改**：门禁裁定与冻结阈值、四个安装/卸载脚本（`deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`）、`install.sh` 历史 `M`、灰度开关（`frontend_v2.inc.php` 仍显式全关）、前端 TS 源码与 Vite 产物 / manifest、两个旧页面入口、`api/problem-ajax.php`、旧模板开关分支之后的任何字节、数据库与判题数据。
- **版本控制**：本轮**未执行任何 git 写操作**（未 `git add` / 未提交 / 未 push / 未改分支历史）；W2 落地轮的未提交资产保持原状。

## 三、所做改动（4 个文件）

| # | 文件 | 改动 | 性质 |
|---|---|---|---|
| 1 | `src/web/theme/problem/problem_v2.php` | sections 首屏：对 `format=html_sanitized` 的 `hint` 先 `strip_tags()` 去标签（`<br>` / `</p>` / `</div>` 转换行）并 `trim`，再经 `$e()` 转义输出；其他 format 原样。解决无 JS 时把 `<p>` / `<div class="md">` 等 HTML 字面量暴露给用户的问题 | **唯一运行时代码改动**；前端增强仍从数据岛取原始内容经 DOMPurify 注入（`problem.ts:124-139` 的 `contentByKey` 不依赖 `<pre>` textContent） |
| 2 | `docs/w0-baseline/scripts/verify-b6.php` | §0 新增 1 条 `require_once` 共加载链断言（4 个 DTO 函数同进程共存、无重复定义）；§4 新增 1 条 `strip_tags(` 静态断言 | 纯静态 / 不连库；B6 契约 62 → 64 |
| 3 | `src/web/api/v1/problem.php` | 头注释「严格复刻」改「主体权限 / 隐藏规则复刻」，补充「页面路径的 subnet / 密码 / 限时赛由入口层 `contest-check.php` 把关，端点不经该入口」及 W5 前置指向 | 仅注释，零行为改动 |
| 4 | `src/web/include/problem_dto.php` | 头注释与 `problem_v1_build_problem()` 注释同步精确化 | 仅注释，零行为改动 |

**新建文档**：[`docs/w0-baseline/18-w2-acceptance-audit.md`](../docs/w0-baseline/18-w2-acceptance-audit.md)（8 条标准逐项矩阵、三项观察判定、5 项新发现、修复清单、未闭环归属、门禁状态）。

## 四、验证方式与结果

| 验证项 | 方式 | 结果 |
|---|---|---|
| PHP 语法 | `php -l` × 10 个 W2 PHP 文件 | **10/10 通过** |
| B5 契约 | `php docs/w0-baseline/scripts/verify-b5.php` | **54 PASS / 0 FAIL** |
| B6 契约 | `php docs/w0-baseline/scripts/verify-b6.php` | **64 PASS / 0 FAIL**（新增 2 条生效） |
| W2 黑盒 | `python3 docs/w0-baseline/scripts/verify-w2.py`（dev 在线） | **exit 0；62 PASS / 0 FAIL** |
| 开关配置 | 复跑前后 `cmp` + 直接读取 | 逐字节一致；仍 `'enabled' => false, 'pages' => []` |
| 产物预算 | `npm run check:bundle` | **PASS**：初始 JS raw 78,742 B / gzip 31,327 B；新增资源 raw 90,110 B ≤ 100,352 B（前端源码零改动、产物未重建） |
| 黑盒脚本语法 | `python3 -c "ast.parse(...)"` | **syntax OK** |
| 首屏去标签效果 | 不连库 PHP 探针 | `FIRST_SCREEN` 为纯文本、`NO_ANGLE_LITERAL=true`、`ESCAPED` 仍安全 |
| 冻结脚本 | `git diff --stat -- deploy.sh uninstall.sh uninstall-full.sh` | 空（零改动）；`install.sh` 仍为历史 `M`，未触碰 |
| 临时残留 | `ls` 核对 | 无 `__pycache__` / `.w2-conf-backup` 残留 |

**证据保护**：`verify-w2.py` 复跑会覆写同名归档，执行前已 `cp` 备份。复跑后归档与原件相差 3 行 —— ① T1 `home` / `problemset` 的 `bytes` 差 1 字节（`<!-- cached -->` 类缓存标记长度差异，归一化 sha256 `493e2984f0bd` / `a78e6c24c499` 不变，与 17 号文档 §2 记录的 W1 同类漂移一致）；② T7 `problemset-BoWuzOkd.js` 行序 58 → 59（资源枚举顺序不稳定，`bytes=6380` 不变）。**均与本轮 B6 模板改动无关**，已按规则**还原原始归档** `2026-11-21-w2-verification.txt`，复跑结论仅登记于审查记录，不覆盖证据。

## 五、审查结论

1. **8 条验收标准：3 PASS / 5 部分 / 0 未完成**。「已归档」是批次交付状态，**不等于每条标准 100% 闭环**；「部分」不等于失败，不改变 W2 归档与 G2 签认。
2. **三项实现观察判定**：
   - ① **B5/B6 重复查询**：旧入口 4 类 SQL + v2 模板 `problem_v1_build_list()` / `problem_v1_build_problem()` 各再查一遍，确属事实；但这是 W1「旧入口零改动 → 模板层切换」范式的固有代价，消除需改旧入口，与 B5-4 / B6-4「关闭开关旧页面完全不变」硬约束冲突 → **设计取舍，非缺陷，不改**，登记为未来若成性能瓶颈须单独授权的遗留项。
   - ② **`contest_is_over`**：`$unixnow > $end_time` ≡ `strtotime($endTime) < time()`，数学等价；`strtotime` 失败时新逻辑更保守；且该字段仅作 DTO 展示、不参与权限判定。**但发现实质差异**：`api/v1/problem.php` 不经 `pages/problem/problem.php`，因此不执行 `include/contest-check.php` 的 subnet / 密码 / 未开始 / 个人限时赛把关 → **API 端点比赛模式权限弱于页面入口**。本轮不改行为（属架构决策，触及 B6-2），已修正注释并**登记为 W5 终验 / 生产全量灰度放量的独立前置**。
   - ③ **`require_once` 加载链**：无循环、无同名函数、`require_once` 防重 → **无缺陷**，补 1 条契约断言闭环（观察闭环）。
3. **5 项新发现**：F1 NOIP keyword 默认值（非缺陷，与 W1 DTO 惯例一致，不改）；F2 首屏 `html_sanitized` HTML 字面量（**已修复**）；F3 错误页 `$used_in_contests` 信息降级（可接受）；F4 比赛模式空结果旧入口 warning（DTO 更健壮，非回归）；F5 B5 端点 require 链（dev 实测 200 已覆盖，不改）。

## 六、遗留问题与后续建议

| 子项 | 归属 |
|---|---|
| 真实浏览器交互回归（筛选/分页/深链/前进后退/刷新/滚动恢复/比赛上下文）、真实 DB 权限矩阵、恶意样本 / XSS 注入 / 320px / 公式快照 / 代码高亮 / 题面相对图片 / PDF 权限与懒加载 / 真实 CLS | **V5 造数 + W5 终验**（dev `problem` 表为空，本轮不伪造） |
| **API 端点比赛模式未过 `contest-check.php`** | **W5 终验 / 生产全量灰度放量独立前置（本轮新增）**，需先做「API 是否与页面入口完全同权」的架构决策 |
| B5/B6 重复查询 | 已知设计取舍；如成瓶颈须项目所有者**单独授权**（触及旧入口零改动约束） |
| 绝对 LCP p75 7592 ms > 2500 ms、`A-LCP`、生产全量灰度 | **B11 退场 Semantic UI 后复核 / 生产放量与 W5 终验**；12:14 分支 2 签认不覆盖，不洗白 |

## 七、门禁状态（本轮不变）

- G2 仍为 **2026-11-21 12:14「采用分支 2」有条件放行**，W2 已解锁；绝对 LCP **仍 FAIL**，03 §8 阈值未改，`A-LCP` 保持启用。
- **生产全量灰度未放行**：V5 造数、生产只读观测 p75、真实灰度窗口、V4 301 实测、P7 补丁灰度，以及本轮新增的 API 端点比赛模式权限差异，均为独立前置。
- 四个安装/卸载脚本继续冻结；`install.sh` 历史 `M` 未触碰、未回滚、未纳入任何提交。

## 八、结论

W2（B5/B6）的 8 条验收标准已首次逐项映射到证据与判定，三项实现观察全部结案，1 项可安全闭环缺陷已修复。全部复跑 **B5 54 / B6 64 / 黑盒 62 / 产物预算 PASS / 10 文件 `php -l` 全绿**，开关全关路径零变化，归档证据按保护规则还原。**不改变任何门禁裁定、不扩大解释「已归档」、不视为生产可全量放量。**
