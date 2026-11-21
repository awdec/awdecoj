# W0 / B0 基线冻结与回归资产

- 文档状态：**已评审签认、已归档**（B0 是 W0 地基波次的第一批；签认记录见 [11-review-signoff.md](11-review-signoff.md)）
- 交付日期：2026-11-20；**2026-11-21 更新**：B1 的 G1 硬门禁已由项目所有者书面签认通过（[11 §8](11-review-signoff.md)），W1（B2/B3/B4）已解锁开工；**同日 W1 收尾完成实现自验、产物重建、验收归档、台账回填与 L8/S4 真实切换补演练**；**同日 L10 补齐（B2 完整组件库 / Storybook / 组件级 axe / 视觉回归基线）与 G2 可代码闭环部分（遥测链路、监控看板 v1、告警规则、Web Vitals 真测）落盘**，判定见 [14-g2-metrics.md](14-g2-metrics.md)；**同日第二轮「继续 G2」补正判定口径、交付 [16 · L11 服务端基线偏差整改项](16-l11-remediation.md) 与治理可行性实测**，见 §8；**同日 12:14 第三轮：项目所有者书面签认「采用分支 2」→ G2 有条件放行、W2 解锁，生产全量灰度未放行**，见 §8.5 与 [11 §9](11-review-signoff.md)；**同日第四轮「继续完善 W1 · 授权审查」**：逐项核对 §5 B2/B3/B4 共 14 条验收标准（8 PASS / 6 部分）、审查复跑全门禁、处置 10 项审查发现（9 项修正、1 项登记待用户授权），见 [17 · W1 验收标准逐项审查与完善记录](17-w1-acceptance-audit.md)；**同日第五轮（14:17 授权）**：基线资产 / 报告 / 前端源码 / CI 工作流纳入版本控制并提交，F10 干净 CI 阻断解除；提交前自纠 F11（`slide0.jpg` 磁盘 309,760 B 与浏览器计时 310,060 B 属双口径，非抄写错误），见 [提交轮工作报告](../../report/2026-11-21/1420-version-control-and-f11.md)；**同日第六轮（14:30 授权）**：118 个历史遗留删除按显式路径清理、仓库与磁盘对齐，登记 `hoj.css` 的 `menu_bg.png` 既有 404 与 `docs/migration*` 的 `settle.php` 过时描述两项发现，`install.sh` 历史 `M` 仍保留，见 [清理报告](../../report/2026-11-21/1432-cleanup-118-deletions.md)；**同日第七轮：W2（B5/B6）落地**（题目列表 + 题目详情与内容渲染链），新增 `verify-b5.php` / `verify-b6.php` 契约单测与 `verify-w2.py` 黑盒验收 **62 PASS / 0 FAIL**、CI 扩展、台账与文档同步；**dev 空题库（V5 受阻），B6 题面首屏 / PDF 权限与懒加载等真实 HTTP 实测顺延，不伪造**；绝对 LCP 仍 FAIL、生产全量灰度未放行，见 [W2 工作报告](../../report/2026-11-21/1617-w2-completion.md)；**同日第八轮「继续完善 W2 · 独立审查」**：逐项核对 §5 B5/B6 共 8 条验收标准（3 PASS / 5 部分）、三项实现观察全部结案、修复首屏 `html_sanitized` 去标签缺陷、B6 契约 62 → 64 PASS；新发现「API 端点比赛模式权限弱于页面入口」登记为 W5 / 生产放量独立前置；门禁状态不变，见 [18 · W2 验收标准逐项审查与完善记录](18-w2-acceptance-audit.md) 与 [审查轮工作报告](../../report/2026-11-21/1749-w2-audit-and-refinement.md)
- 上游：[前端现代化重构方案](../frontend-modernization-plan.md) · [前端重构分批落地计划](../frontend-modernization-batches.md) §5 B0
- 适用范围：前台六个关键页面及公共壳；后台管理、判题核心、数据库结构均不在本批范围
- 本批红线：**零运行时代码改动**。全部产出为文档与测试资产，`git status` 中不得出现 PHP/JS/CSS/配置/部署脚本的变更

---

## 1. 资产清单与验收对照

| 文件 | 对应交付物 | 对应验收项 |
|---|---|---|
| [01-current-state-inventory.md](01-current-state-inventory.md) | 现状清单、路由清单、301 清单 | 权限矩阵与 301 清单逐项核对 |
| [02-permission-matrix.md](02-permission-matrix.md) | 权限矩阵、结果/语言枚举、可见性判定 | 权限矩阵无遗漏，含查询串透传用例 |
| [03-baseline-measurement.md](03-baseline-measurement.md) | 基线报告、浏览器/设备矩阵、数据规模 | 基线可重复测量、脚本与数据归档 |
| [04-regression-suite.md](04-regression-suite.md) | 回归用例库 | 关键路径用例齐全 |
| [05-api-v1-openapi.yaml](05-api-v1-openapi.yaml) | `/api/v1` OpenAPI（B0 草案 + **B4 状态 DTO 定稿回填**） | 覆盖主方案 §6.1 全部资源，错误与状态码语义明确 |
| [06-design-tokens.md](06-design-tokens.md) | 设计令牌表、浅/深主题 | 视觉规范通过评审 |
| [07-motion-spec.md](07-motion-spec.md) | 动效规范、场景矩阵、减少动态效果策略 | 动效规范通过评审 |
| [08-page-prototypes.md](08-page-prototypes.md) | 六类页面原型规格（含空/错/加载/无权限态） | 原型通过评审 |
| [09-decision-record.md](09-decision-record.md) | D1–D8 决策记录、依赖版本、性能预算、验收口径 | D1–D8 有书面结论 |
| [10-rollback-drill.md](10-rollback-drill.md) | 回滚演练手册 **v2（B1 可执行版，G1 已签认；§4/§7 补 W1 S4 真实切换）** | 回滚手册与 S1–S7 实演练记录、S4 真实两版切换 |
| [11-review-signoff.md](11-review-signoff.md) | B0 评审签认、D1–D8 签认、**§8 G1 门禁书面签认（W1 开工闸门）** | 签认留痕、带条件项登记 |
| [12-w1-precondition-review.md](12-w1-precondition-review.md) | **W1 前置整改复核（V4/V5/P7）与 P7 独立安全评审** | B3 开工依据、root 运维命令清单、遗留登记 |
| `scripts/measure-baseline.sh` | 可复测基线采集脚本 | 测量脚本归档 |
| `scripts/check-redirects.sh` | 301 与查询串透传校验脚本 | 查询串透传用例可执行 |
| `scripts/rollback-drill.sh` | 回滚演练前置条件只读自检 | 回滚演练留痕 |
| `scripts/verify-b1.py` | B1 黑盒 HTTP 验收（T1–T6） | G1 零变化 / 降级 / 灰度 / 回滚 |
| `scripts/verify-b1-php.php`、`scripts/verify-b1-php.sh` | B1 PHP 侧确定性单测（10 场景独立进程） | loader / 开关 / 缓存隔离 |
| `scripts/verify-b3.php` | **B3 首页 / 会话 DTO 契约单测（44 项，不连库）** | HomeDTO / SessionDTO 字段与旧入口行为 |
| `scripts/verify-b4.php` | **B4 状态 DTO 契约与权限矩阵单测（64 项，不连库）** | DTO 白名单 / 权限 / 可见性 / 旧协议兼容 |
| `scripts/verify-w1.py` | **W1 黑盒 HTTP 验收（T1–T7：零变化 / 灰度 / 回滚 / API 契约头 / D6/D7 / 产物内容有效性）** | W1 批次验收 |
| `scripts/verify-b5.php` | **B5 题目列表契约单测（57 项，不连库）** | ProblemListDTO / 筛选优先级 / 权限 / 纯文本 / D5 / `show_tag` / `replaceState` / `check-bundle` 静态断言 |
| `scripts/verify-b6.php` | **B6 题目详情契约单测（67 项，不连库，本地 stub `bbcode_to_html`；含 §0 共加载链与 §4 首屏去标签/比赛校验断言）** | ProblemDTO / sections / samples / pdf / permissions / PDF 直出 / 比赛权限 / 零 `innerHTML` |
| `scripts/verify-w2.py` | **W2 黑盒 HTTP 验收（T1–T7：全关基线 / 灰度两页 / 两个 API / PDF 边界与回滚 / 注入产物内容有效性）** | W2 批次验收；需 dev 在线，`finally` 恢复全关配置 |
| `../../src/web/frontend/scripts/verify-w2-browser.mjs` | **W2 真实 Chromium 浏览器验收（28 项，受控 mock DTO + 真实 Vite 产物）** | B5 交互/滚动恢复/`show_tag`/320px；B6 消毒链/XSS/PDF 懒加载/B9 上下文/MathJax |
| `scripts/rollback-s4-drill.py` | **W1 / L8 · S4 真实两版产物切换回滚演练（20 项）** | 关闭开关 / 换 manifest 回退 / 切回当前版本 / 无 404 |
| `baseline-data/2026-11-20-run1.tsv` | 实测基线数据（2 轮 × 25 项） | 数据规模与基线数据归档 |
| `baseline-data/2026-11-20-redirects.txt` | 301 校验实测结果 | 偏差留痕 |
| `baseline-data/2026-11-20-rollback-precheck.txt` | 回滚前置条件自检结果 | 回滚演练留痕 |
| `baseline-data/2026-11-20-b1-precheck.tsv` | B1 开工前基线复测（2 轮 × 25 项） | 签认实测依据 |
| `baseline-data/2026-11-20-redirects-b1.txt`、`…-rollback-b1.txt` | 301 / 回滚复测留痕 | V4 复现与回滚自检 |
| `baseline-data/pre-b1-html/*.html` | 改动前 3 页 HTML（剥离缓存标记）+ sha256 | G1 / W1 逐字节对比基准 |
| `baseline-data/2026-11-20-b1-verification.txt` | B1 黑盒验收实测（26 PASS / 0 FAIL） | G1 证据 |
| `baseline-data/2026-11-20-b1-php-tests.txt` | B1 PHP 单测实测（10 场景 / 37 断言） | G1 证据 |
| `baseline-data/2026-11-20-b1-reproducible-build.txt` | 干净环境 `npm ci`+`build` 逐字节一致性 | G1 第 1 项证据 |
| `baseline-data/2026-11-20-b1-manifest.json` | **B1 产物 manifest 快照（供 S4 真实切换演练复现）** | L8 演练输入 |
| `baseline-data/2026-11-21-w1-verification.txt` | **W1 黑盒验收实测（56 PASS / 0 FAIL，含 T7 产物内容校验）** | W1 批次证据 |
| `baseline-data/2026-11-21-w2-verification.txt` | **W2 黑盒验收实测（62 PASS / 0 FAIL，含 T7 B5/B6 注入产物分 chunk 校验）** | W2 批次证据；附 dev 空题库边界声明 |
| `baseline-data/2026-11-21-w2-browser-verification.txt` | **W2 真实 Chromium 浏览器验收实测（28 PASS / 0 FAIL，受控 mock DTO）** | B5 交互/320px/XSS 与 B6 消毒链/PDF 懒加载/MathJax 浏览器级证据 |
| `baseline-data/2026-11-21-w1-php-contracts.txt` | **W1 PHP 语法（13 文件）+ B3 44 / B4 64 契约单测实测** | W1 契约证据 |
| `baseline-data/2026-11-21-w1-frontend-gates.txt` | **W1 前端全门禁、单测 51、两次 build 复现、体积预算实测** | W1 工程证据 |
| `baseline-data/2026-11-21-w1-s4-rollback-drill.txt` | **W1 / L8 · S4 真实两版产物切换演练（20 PASS / 0 FAIL）** | L8 闭环证据 |
| [13-monitoring-dashboard.md](13-monitoring-dashboard.md) | **G2 监控看板 v1 规格**（数据链路、事件模型、隐私约束、M1–M13、A-* 告警规则、通道） | 补齐「监控与告警可用」的验收定义 |
| [14-g2-metrics.md](14-g2-metrics.md) | **G2 指标实测与门禁判定**（Web Vitals 真测、LCP 归因、看板/告警演练、遗留与放条件） | G2 判定唯一依据 |
| [15-b2-dependency-review.md](15-b2-dependency-review.md) | **B2 新增依赖评审**（许可证、漏洞扫描、体积收益、CI 成本） | 09 §3.2 新增依赖准入 |
| `scripts/monitor-dashboard.py` | **看板聚合 + 告警规则引擎 + 静态 HTML 生成**（`--selftest` / `--fail-on-alert`） | 监控与告警可执行 |
| `dashboard/index.html`、`dashboard/alerts.json` | 监控看板 v1 产物与告警文件 | 看板可用证据 |
| `visual-baseline/manifest.json` + 37 张 PNG | **B2 视觉回归基线**（浅/深 × 桌面/移动 × 完整/减少动效） | L10 视觉基线 |
| `baseline-data/2026-11-21-w1-component-axe.txt` / `.json` | **组件级 axe 实测**（23 story，serious/critical = 0） | L10 可访问性 |
| `baseline-data/2026-11-21-w1-visual-baseline.txt` | **视觉基线生成与 `--check` 复测**（37 张逐字节比对，差异 0，横向溢出 0） | L10 视觉复现 |
| `baseline-data/2026-11-21-w1-monitoring-dashboard.txt` | **监控看板 v1 生成报告**（M1–M13、A-* 规则判定） | G2 监控可用 |
| `baseline-data/2026-11-21-w1-alert-selftest.txt` | **告警规则引擎演练**（CASE1/2/3 = PASS） | G2 告警可用 |
| `baseline-data/2026-11-21-w1-web-vitals.txt` / `.json` | **Web Vitals 真测**（Slow 4G + CPU 4×，双版本各 5 次取 p75） | G2 指标实测 |
| `baseline-data/2026-11-21-w1-lcp-diagnosis.json` | **LCP 归因诊断**（navigation 时序、LCP 候选元素、最慢资源） | 区分遗留基线与 v2 回归 |
| `baseline-data/2026-11-21-w1-l10-g2-verification.txt` | **本轮全量复验汇总**（依赖/构建/全门禁/L10/G2/黑盒/CI 的退出码与关键数字） | 补齐轮次工程证据 |
| [16-l11-remediation.md](16-l11-remediation.md) | **L11 服务端基线偏差整改项（已签认 · 分支 2 生效）**：定量归因、P0–P3 分级治理、治理可行性实测、责任批次（B11）、复测触发、**§6.1 签认裁定与生效范围** | B3 验收标准**分支 2** 所需整改项；2026-11-21 12:14 已批准 |
| `baseline-data/2026-11-21-g2-branch2-signoff.json` | **分支 2 书面签认记录（机器可读）**：签认人 / 时间 / 逐条裁定 / 生效闸门 / 保留项；`agent_self_approval=false` | 判定脚本与 CI 护栏的事实源 |
| `scripts/g2-relative-check.py` | **G2 判定证据生成器**：读取签认记录，输出 A 相对判定 / B 分支 1 / **B2 分支 2** / C 产物预算 / D P0 / E 告警 + F/G 生产窗口 N/A | G2 判定可复测、防伪造、防绝对 LCP 洗白 |
| `baseline-data/2026-11-21-w1-g2-relative.txt` | **G2 判定证据**（逐次 5/5 相对不劣化、分支 1 仍 FAIL、分支 2 已批准、**G2 放行（分支 2，有条件）/ W2 解锁**、生产全量灰度未放行） | G2 判定唯一可复测依据 |
| `baseline-data/2026-11-21-w1-l11-probe.txt` / `.json` | **L11 治理可行性探针**（6 组 × 5 次；证明局部治理后 LCP 仍 6504 ms，绝对预算在混合期不可达，且异步 CSS 会把 legacy CLS 推到 0.5793） | 16 整改项量化依据 |
| `../../src/web/frontend/scripts/probe-l11-lcp.mjs`（`npm run probe:l11`） | 治理探针工具：**不落盘公共壳**，只改写浏览器内 HTML 响应 + control 组对照 | 整改项复测 |
| `baseline-data/2026-11-21-w1-g2-round2-verification.txt` | **G2 第二轮全量验证汇总**（全门禁 7/7、黑盒 56 PASS、判定 A–G、探针 6 组、CI/链接检查、工作区状态） | 第二轮工程证据 |
| `baseline-data/2026-11-21-w1-g2-branch2-verification.txt` | **G2 第三轮签认验证汇总**（签认落盘、判定链、CI 护栏、全门禁复跑、黑盒、链接、工作区状态） | 签认轮次工程证据 |
| [17-w1-acceptance-audit.md](17-w1-acceptance-audit.md) | **W1 验收标准逐项审查与完善记录**：§5 B2/B3/B4 共 14 条验收标准 ↔ 证据矩阵（8 PASS / 6 部分）、未闭环子项归属、9 项审查发现与处置、审查轮复跑结果与边界声明 | 明确「已归档」的准确含义；不改变 12:14 签认与 W2 解锁 |
| [18-w2-acceptance-audit.md](18-w2-acceptance-audit.md) | **W2 验收标准逐项审查与完善记录**：§5 B5/B6 共 8 条验收标准 ↔ 证据矩阵（3 PASS / 5 部分）、三项实现观察结案、5 项新发现、4 文件可安全闭环修复、复跑与证据保护、未闭环子项归属 | 明确「已归档」不扩大解释；新增「API 端点比赛模式权限差异」为 W5 / 生产放量独立前置；不改变 12:14 签认与 W2 解锁 |

`scripts/` 下脚本为**测试资产**，不由 Web 运行时加载，需人工在 dev 实例执行；`baseline-data/` 为实测归档，不是运行时数据。

---

## 2. 复测方法

在 `docs/w0-baseline/` 下执行（依赖 `curl`，只读 GET，不写库、不提交、不触发判题）：

```bash
# 1) 基线采集：2 轮 × 25 项，输出可重复性判定
bash scripts/measure-baseline.sh --runs 2 --check --out baseline-data/$(date +%F)-rerun.tsv

# 2) 47 条旧根路径 301 与查询串透传校验
bash scripts/check-redirects.sh

# 3) 回滚演练前置条件只读自检
bash scripts/rollback-drill.sh

# 4) B1 黑盒验收（需 dev 实例在线；会临时写开关配置/损坏 manifest，finally 中恢复）
/usr/bin/python3 scripts/verify-b1.py

# 5) B1 PHP 侧确定性单测（10 场景各自独立进程，不触碰真实产物）
PHP_BIN=/usr/bin/php bash scripts/verify-b1-php.sh

# 6) W1 契约单测（纯函数 + fixture，不连接数据库，dev 无需造数）
/usr/bin/php scripts/verify-b3.php
/usr/bin/php scripts/verify-b4.php

# 7) W1 黑盒 HTTP 验收（需 dev 在线，T1–T7；会临时写开关配置，finally 中恢复）
/usr/bin/python3 scripts/verify-w1.py

# 8) S4 真实两版产物切换回滚演练（需 dev 在线 + 两版 hash 产物共存；
#    临时替换 manifest 与开关配置，finally 中一律恢复）
/usr/bin/python3 scripts/rollback-s4-drill.py

# 9) L10 组件级门禁（Storybook 静态站 + 真实 Chromium）
cd ../../src/web/frontend
npm run build:storybook       # 23 story / 7 docs，storybook-static/ 不入库
npm run a11y:components       # WCAG 2.0/2.1/2.2 A+AA，逐 story
npm run visual:baseline       # 生成 37 张基线（仅在换参考机/浏览器后执行）
npm run visual:check          # 逐字节复测，差异 0 才 PASS

# 10) G2 遥测 / 看板 / 告警 / Web Vitals
cd ../../src/web/frontend
npm run measure:vitals        # Slow 4G + CPU 4×，双版本各 5 次；需 dev 在线
node scripts/diagnose-lcp.mjs # LCP 超预算时做归因
cd ../../../..
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest
/usr/bin/python3 docs/w0-baseline/scripts/g2-relative-check.py   # G2 判定证据（读取签认记录，只读归档数据）
/usr/bin/python3 docs/w0-baseline/scripts/g2-relative-check.py --fail-on-gate  # 值守：放行且证据完整才 exit 0

# 11) G2 第二轮：L11 治理可行性探针（需 dev 在线；不落盘公共壳）
cd src/web/frontend
npm run probe:l11             # 6 组 × 5 次，输出 2026-11-21-w1-l11-probe.{txt,json}
```

> 前端源码变更后必须重跑 `cd src/web/frontend && npm run build` 再执行第 7/8 步：B1 占位产物（home JS 仅 1 B）曾被注入且能通过「路径存在」断言，`verify-w1.py` 的 T7 已补上「真实 GET 并校验产物内容非空、含岛屿代码」的防护。

也可以对指定环境复测：

```bash
bash scripts/measure-baseline.sh --base http://127.0.0.1:8080 --runs 3
bash scripts/check-redirects.sh --base http://127.0.0.1:8080 --conf ../../migration/legacy-redirects.conf
```

**复测口径**：响应体积偏差 0 为通过；≤ 3 字节且两轮页面缓存标记不同判为「缓存标记差异」，属确定性差异；其余为 WARN。`time_total` 不设硬阈值（dev 环境噪声大）。Web Vitals / INP / CLS 需另用 Lighthouse CI 与 Playwright 在浏览器内采集，本脚本只做 HTTP 层测量。

---

## 3. 本次实测的关键结论（先看这个）

1. **dev 实例在线但数据为空**：`127.0.0.1:8080` 返回 200，`OJ_NAME=MYOJ-DEV`；但 `problem.php?id=1000` 返回「错误信息」页、`status-ajax.php?solution_id=1` 返回查无记录分支 `10, 0, 0,unknown,0`。**当前 dev 实例没有题目与提交数据**，与 D8「判题端到端需先建题 + 传数据」一致。因此本批基线只覆盖壳层响应与静态资源量级，**真实数据规模下的基线必须在建题造数后重采**（见 03 待测项）。
2. **dev 实例未加载 301 兼容层**：47 条旧根路径全部返回 404 而非 301。规则清单本身已逐条核对无误，但运行时验证需在加载了 `docs/migration/legacy-redirects.conf` 的环境（生产或补 include 的 dev）复测；这是 B3/B11 前的整改项，不阻塞 B0 文档冻结。2026-11-21 复核结论见 [12](12-w1-precondition-review.md) §1。
3. **基线可重复性通过**：2 轮 × 25 项全部 OK，其中 6 个页面的 3 字节差异均由 `<!--not cached-->` / `<!-- cached -->` 标记切换引起，已单独判定，不是测量抖动。
4. **首屏资源量级**（未压缩、不含字体/图片/内联脚本）：全站 CSS 约 641 KiB（`semantic.min.css` 单文件 628,345 B 占 98%），全站 JS 约 357 KiB，合计约 **983 KiB**。这是「混合期总资源不得无评审增加超过 10%」的比较基准。
5. **发现 8 项文档/代码偏差**（D2 的 `static/app` 显式同步、D3 的 XFF 缓存键、`?q=user_id` 鉴权旁路、`?t=json` 未脱敏、状态机阈值不一致、CSRF 默认关闭等），全部登记在 [09-decision-record.md](09-decision-record.md) §5，作为 B1/B4/B10 的整改输入。

---

## 4. 与批次计划的追踪

| B0 关键任务 | 落地文件 | 状态 |
|---|---|---|
| 1 固化现状清单 | 01 | 完成 |
| 2 权限矩阵 | 02 | 完成（清单级；运行时验证待 301 兼容层与造数） |
| 3 基线采集 | 03 + scripts + baseline-data | 部分完成（HTTP 层已完成；Web Vitals/真实数据规模待测） |
| 4 回归用例库 | 04 | 完成（用例规格；自动化实现属 B1+） |
| 5 `/api/v1` OpenAPI 草案 | 05 | 完成（草案；B4 状态 DTO 已定稿回填） |
| 6 设计冻结 | 06 / 07 / 08 | 完成（令牌、动效、信息架构与状态矩阵；像素级高保真视觉稿在 B2 补齐） |
| 7 D1–D8 / 依赖版本 / 性能预算 / 验收口径 | 09 + 11 | 完成（书面结论已评审签认，见 11） |
| 回滚演练脚本 v1 | 10 + script | 完成（预演版，B1 后补 S1–S7 实演练；W1 补 S4 真实切换） |

---

## 5. B1 开工签认结论（2026-11-20 21:24）

B0 已完成评审签认并归档，B1 准予开工，签认记录见 [11-review-signoff.md](11-review-signoff.md)。`install.sh` 等安装/卸载脚本按 [AGENTS.md](../../AGENTS.md) 约定**默认冻结，只有用户人为指定需要更新时才修改**，因此「部署接入」中的脚本改动不纳入 B1 默认范围（相关设计结论保留为待指定项）。

签认时对原「开工前须」清单的处置：

1. ✅ 本目录资产通过评审，D1–D8 书面签认（D1/D3/D5 硬约束照准，D2 修订采纳、D3 的 P7 顺延 B3）；
2. ⚠️ 补 include `legacy-redirects.conf`（V4）：当前环境对 `/etc` 无写权限，**带条件签认**为 B3 前置整改，不阻塞 B1 的 G1 门禁；
3. ⚠️ dev 建题 + 传数据（V5）：当前环境无 dev 数据目录与 MySQL 写/连接权限，**带条件签认**为 B3 前置整改，不阻塞 G1；
4. ✅ G1 门禁签认人确定为项目所有者（用户），[分批落地计划](../frontend-modernization-batches.md) §8 台账 B0 已更新为「已归档」、B1 为「进行中」。

> B0 的回滚方式：删除本目录即可，无任何运行时影响。B1 的回滚见 [10-rollback-drill.md](10-rollback-drill.md)（**v2 可执行版**）。

**B1 进展（2026-11-20 22:15）**：实现与自验已完成，台账状态「待门禁签认」。黑盒验收 26 PASS / 0 FAIL、PHP 单测 10 场景 / 37 断言、前端全门禁 7 项、干净环境 `npm ci`+`build` 逐字节一致；文档链接 58 个全部有效。G1 三项自验均 PASS（第 3 项带 S5 冻结遗留 L4），证据见资产清单中 `2026-11-20-b1-*.txt` 三份归档与 [10-rollback-drill.md](10-rollback-drill.md) §6。

## 6. G1 签认与 W1 进展（2026-11-21）

- **G1 硬门禁已书面签认通过**：项目所有者于 2026-11-21 08:08 下达「开始落实 W1 阶段」并明确选择「确认签认并落盘补签」+「全量 W1（含 B3）」。B1 台账状态由「待门禁签认」转「已归档」，W1 解除开工禁令；L4/S5 冻结遗留与 L8 随签认确认接受。完整签认记录见 [11 §8](11-review-signoff.md)，台账见 [分批落地计划 §8](../frontend-modernization-batches.md)。
- **W1 前置整改复核**：V4（dev 301 兼容层）、V5（dev 造数）因 nginx 配置目录 / judge-dev 数据目录 / MySQL auth_socket / dev 凭据四重权限限制仍无法闭环；P7（`cache_start.php` XFF）已完成独立安全评审，结论为中低风险、不构成跨用户泄露，补丁草案已给出但**未应用**（验证前提「造数后单独验证并灰度」未满足）。详见 [12](12-w1-precondition-review.md)，root 运维命令清单见其 §4。
- **W1 交付**：B2 设计系统与公共壳基础（令牌、样式、工具函数与首页岛屿）、B3 首页竖切（`session` / `home` DTO、新版模板、交互岛屿）、B4 状态 DTO 与轮询样板。契约单测 `verify-b3.php` / `verify-b4.php`、黑盒验收 `verify-w1.py` 已补齐；前端岛屿单测在 `src/web/frontend/src/features/` 下。
- **W1 收尾（2026-11-21 本轮）**：上个会话在实现完成后中断，本轮补齐以下未完成项——
  1. 修复 `format:check`（7 个文件经 `npm run format` 归一），前端全门禁复跑全绿；
  2. **重建前端产物**：此前 `static/app/` 仍是 B1 占位版（home JS 仅 1 B），W1 岛屿代码从未进产物；本轮 `npm run build` 产出 `home-D9KjCSTq.js`（67,483 B / gzip 26.7 KiB）等新 hash，两次构建逐字节一致，新增资源 raw 78,883 B 在 98 KiB 预算内；
  3. 补强 `verify-w1.py` 增加 T7「注入产物内容有效性」，黑盒验收 **56 PASS / 0 FAIL**；
  4. 归档四份 W1 实测证据（黑盒 / PHP 契约 / 前端门禁 / S4 演练）；
  5. **补做 L8 / S4 真实两版产物切换演练**（`rollback-s4-drill.py`，20 PASS / 0 FAIL），L8 闭环；
  6. 同步 CI 工作流、frontend README、部署/架构/Web 文件/根 README 与执行台账。
- **未完成的验收项（如实登记，不伪造；现为生产全量放量与 W5 终验的独立前置）**：47 条 301 的 HTTP 实测、真实数据规模下的端到端判题与压测、生产 Web Vitals p75、P7 补丁灰度、真实用户灰度窗口的错误率 / 回退率。这些依赖 V4/V5 造数、独立灰度窗口或生产只读观测；**G2 门禁本身已于 2026-11-21 12:14 按分支 2 书面签认有条件放行、W2 解锁**，但上述各项**不因签认免除、不伪造、不视为已测，生产全量灰度未放行**（[11 §9](11-review-signoff.md) / [14 §2.2](14-g2-metrics.md)）。原 L10（B2 完整组件库 / Storybook / 组件级 axe / 视觉回归基线）已于同日补齐，见 §7.1；判定口径补正、L11 整改项与第三轮签认见 §8 / §8.5。详见 [12 §5](12-w1-precondition-review.md)、[11 §6](11-review-signoff.md) 与 [14](14-g2-metrics.md)。

---

## 7. L10 补齐与 G2 修复（2026-11-21 后续轮次）

### 7.1 L10：B2 完整交付已补齐

- 22 个组件（UI / 反馈 / 判题语义 / 动效 / 布局 5 组）+ `COMPONENT_MANIFEST` 单一事实源 + `src/web/frontend/COMPONENTS.md` 文档；
- Storybook 8.6.19（`.storybook/`），**23 story / 7 docs**，`storybook-static/` 本地生成、CI 重建、不入库；
- 组件行为测试 13 项（Vitest + happy-dom + Vue Test Utils），前端单测合计 69 PASS；
- 组件级 axe 真实 Chromium 逐 story 校验 WCAG 2.0/2.1/2.2 A+AA：**23/23 PASS，serious/critical/minor/moderate 全 0**，报告含 `incompleteRules` 明细；
- 视觉回归基线 **37 张 PNG + manifest**（浅/深 × 1366×768 / 320×568 × 完整/减少动效），`Date.now` 冻结、sha256 逐字节复现、`--check` 差异 0、320px 横向溢出 0；
- 新增依赖按 09 §3.2 做许可证/漏洞/体积评审，见 [15](15-b2-dependency-review.md)；生产依赖漏洞 0。

### 7.2 G2：可代码闭环部分已交付，门禁仍未放行

- 补齐了此前全库缺失的「监控看板 v1」规格：[13](13-monitoring-dashboard.md) 定型数据链路、事件模型、隐私约束、M1–M13 指标、A-* 告警规则与通道；
- 落地遥测链路：`src/web/frontend/src/app/telemetry.ts` → `POST /api/v1/telemetry.php` → `src/web/var/telemetry/YYYY-MM-DD.jsonl` → `monitor-dashboard.py` → `dashboard/index.html` + `alerts.json`；`--selftest` 3/3 PASS，`--fail-on-alert` 可用；
- 落地 Web Vitals 真测（`measure-web-vitals.mjs`，Slow 4G + CPU 4×、双版本各 5 次、p75、MATCH 版本断言）与 LCP 归因诊断（`diagnose-lcp.mjs`）；
- **门禁判定**：Web Vitals 绝对预算 LCP 仍 FAIL，且真实灰度错误率/回退率需真实用户窗口、生产 p75 需 V5 造数与生产只读观测复核。按 03 §8「服务端基线问题单独治理，不得通过延迟前端指标定义掩盖」，如实登记遗留，**G2 未通过，W2（B5/B6）仍不得开工**。完整判定与放条件见 [14](14-g2-metrics.md)。

### 7.3 脚本健壮性修正

本轮发现并修复三处会影响验收可信度的问题（详见 [14](14-g2-metrics.md) §6）：

1. `verify-w1.py` / `rollback-s4-drill.py` 的 `unlink()` 在本机沙箱批量删除守卫下会直接终止进程并留下「灰度开启」脏配置；改为写入显式全关配置（与 `frontend_v2_config()` defaults 等价）；
2. PHP opcache 以秒级 mtime 判定 include 文件变更，同一秒内覆写会被视为未变更 → 三个脚本统一在写入前跨过 1 秒边界，并为 Web Vitals 增加 `variantMatch` 断言，防止旧版页面混入灰度样本；
3. `rollback-s4-drill.py` 原硬编码 W1 hash，前端重新构建后即失效；改为从 `manifest.json` 运行时推导。

---

## 8. G2 第二轮：判定口径补正与 L11 整改项（2026-11-21「继续 G2」）

### 8.1 补正了什么

[14 §2.1](14-g2-metrics.md) 复核冻结文档后确认，上一版判定只套用 03 §8 的绝对阈值，遗漏两条同属已冻结口径的原文：

- 分批计划 §5 **B3 验收标准**：「预算达标……**或与经批准的服务端基线偏差有整改项**」—— 预算达标是 **OR 双分支**；
- 主方案 §12.2：「灰度期间**比较新旧版本**的 LCP/INP/CLS、提交成功率、错误率和回退率」——「首页灰度指标」含相对比较。

该轮补正**不修改任何冻结阈值、不把 G2 改判为通过**，只把阻塞性质从「绝对预算无解」收敛为「① 待签认人对分支 2 整改项书面批准；② 待生产灰度窗口」。03 §8 末句禁止的是「掩盖 / 推迟指标定义」，如实登记独立治理项不违反该条。**① 已于 12:14 完成（见 §8.5）；② 按签认定位为生产放量与 W5 终验前置，不构成 W2 开工门禁。**

### 8.2 本轮新增交付

| 交付 | 内容 |
|---|---|
| [16 · L11 整改项（第二轮为待签认稿，12:14 已签认）](16-l11-remediation.md) | 定量归因、P0–P3 分级治理、责任批次（B11）、复测触发、风险与回退、**5 条待签认条目** → §6.1 记录裁定与生效范围 |
| `scripts/probe-l11-lcp.mjs` + `2026-11-21-w1-l11-probe.{txt,json}` | **不落盘公共壳**的治理可行性实测：6 组 × 5 次，route 改写加载优先级 + control 对照 |
| `scripts/g2-relative-check.py` + `2026-11-21-w1-g2-relative.txt` | G2 三判据的可自动核查部分固化为可复测脚本；真实灰度窗口与生产 p75 显式 N/A |
| CI 扩展 | 16 steps；新增「G2 判定证据一致性」护栏，防止悄悄改阈值或伪造「G2 通过」 |

### 8.3 实测结论（负面结论，如实归档）

| 版本 / 组 | LCP p75 | CLS p75 | 相对 control |
|---|---:|---:|---|
| gray / control | 7460 ms | 0.036 | — |
| gray / preload-lcp | 7456 ms | 0.036 | −4 ms（0.1%，无效） |
| gray / async-semantic | 6732 ms | 0.0792 | −728 ms（9.8%） |
| gray / combined | **6504 ms** | 0.0792 | −956 ms（12.8%），**仍是 2.5 s 预算的 2.6 倍** |
| legacy / combined | 6772 ms | **0.5793** | −1580 ms（18.9%），**CLS 超预算 5.8 倍** |

三条关键结论：

1. **分支 1 绝对预算在 混合期物理不可达**：Slow 4G 下 2.5 s 只允许约 500 KiB 首屏关键路径，而 `semantic.min.css` 单个就 629 KB；需削减约 70%，等同于 B11 退场 Semantic UI。
2. `preload-lcp` 对灰度版几乎无效 —— v2 轮播已是 `<img loading="eager">`，不引入无效改动。
3. 「异步 CSS」捷径会把 legacy CLS 推到 0.5793、INP 逼近 200 ms，**不可直接上线**；须内联 critical CSS 并跑 D7。

方法学校验：gray/control 经 route 得 7460 ms，`measure-web-vitals.mjs`（不拦截）得 7592 ms，差 132 ms / 1.8%，组间对照有效。

### 8.4 状态（第二轮时点）

**该轮 G2 仍未放行，W2（B5/B6）继续冻结。** 分支 2 的「经批准」、V5 造数、生产只读观测、真实灰度窗口（M9/M10/M12）均非代理可自批或可伪造；`A-LCP` 告警保持启用、不静默不调参。逐项待确认内容见 [16 §6](16-l11-remediation.md)。**该状态已于 12:14 被第三轮签认取代，见 §8.5。**

### 8.5 第三轮：分支 2 书面签认（2026-11-21 12:14）

- **指令**：「采用分支 2」；**签认人**：项目所有者（用户），与 G1 同一签认人；代理仅代为记录，不代行批准。完整记录见 [11 §9](11-review-signoff.md)、[16 §6.1](16-l11-remediation.md)、机器可读 [`2026-11-21-g2-branch2-signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)。
- **裁定**：[16 §6](16-l11-remediation.md) 第 1 / 2 / 4 / 5 项同意，第 3 项（维持分支 1、W2–W4 冻结至 B11）不选。

| 闸门 | 签认前 | 签认后 |
|---|---|---|
| **G2（B3 → W2）** | 未放行 | **放行（分支 2，有条件）** |
| **W2（B5/B6）开工** | 冻结 | **解锁，可开工** |
| 生产全量灰度放量 | 未放行 | **未放行（不变）** |
| 绝对 LCP 复核 | 阻塞 G2 | **顺延 B11 退场后**（[16 §5](16-l11-remediation.md) 触发条件 1） |
| V5 / 生产观测 / 真实灰度窗口 / V4 / P7 | G2 独立前置 | **生产放量与 W5 终验的独立前置**，保留、不免除、不伪造 |

- **判定链同步**：[14 判定书 §2.2](14-g2-metrics.md)、[`g2-relative-check.py`](scripts/g2-relative-check.py)（新增 B2 判定、读取签认记录、结论改为放行）、[`2026-11-21-w1-g2-relative.txt`](baseline-data/2026-11-21-w1-g2-relative.txt)、CI「G2 judgement evidence consistency」护栏（新增签认记录字段校验，断言 B 分支 1 仍 FAIL、F/G 仍 N/A、生产放量未放行）。
- **明确不改变**：绝对 LCP 7592 ms > 2500 ms 仍记 **FAIL**（03 §8 阈值一字未改、8.4 s 未写成达标）；`A-LCP` 保持启用、不静默不调参、看板继续如实显示超标；L11 治理 P0–P2 全部零落盘、公共壳未改动（D6/D7 不触发）；G3/G4 不受本次签认覆盖；四个安装/卸载脚本零改动、灰度开关仍默认全关。
- **复测命令**：`python3 docs/w0-baseline/scripts/g2-relative-check.py`（生成判定证据）与 `--fail-on-gate`（值守：放行且证据完整才 exit 0）。
