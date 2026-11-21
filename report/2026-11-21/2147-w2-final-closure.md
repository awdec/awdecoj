# 工作报告 · W2 阶段完善与浏览器验收收口（2026-11-21 21:47）

## 一、任务目标

完成 W2（B5 题目列表 / B6 题目详情）在宿主机上的构建、全门禁、产物预算、契约单测、黑盒 HTTP 验收与真实 Chromium 浏览器验收闭环，修复实测暴露出的预算统计漏洞、ESLint 问题、320px 移动端溢出与测试夹具细节，并同步更新审查文档与批次台账。

## 二、接续修复与收口内容

在 [`2108-w2-fixes.md`](2108-w2-fixes.md) 修复的基础上，宿主机实测先后暴露了以下问题并全部定位修复：

1. **ESLint 检查（`scripts/verify-w2-browser.mjs`）**：
   - 修复 `Buffer`、`Element`、`sessionStorage` 未显式从 `node:buffer` / `window` 引用，以及 `setter` 返回值（`no-setter-return`）共 5 处错误，并调整新增行折行以通过 Prettier（`printWidth: 100`）与 `format:check`。
2. **Chromium 浏览器实测暴露的 1 处真实样式缺陷与 4 处夹具/断言细节**：
   - **【真实缺陷】B5 320px 视口横向溢出（`scrollWidth=349 > 320`）**：在 [`src/web/theme/problem/problemset_v2.php`](../../src/web/theme/problem/problemset_v2.php) 补齐 `.oj-problemset, .oj-problemset * { box-sizing: border-box }` 与移动端单元格/标签 `overflow-wrap: anywhere; word-break: break-word`、`max-width: 100%`，复测降至 `scrollWidth=320`。
   - **分页 strict mode 定位冲突**：[`verify-w2-browser.mjs`](../../src/web/frontend/scripts/verify-w2-browser.mjs) 改用 `.first().click()` 精确点击页码 `2`。
   - **滚动恢复测试顺序**：先填写筛选词再滚至 `600px`，改用 `requestSubmit()` 避免 Playwright `.fill()`/`.click()` 自动滚回顶部。
   - **B6 `rawLeft=1` 与相对图片 `img=0`**：分别断言 `markdown`/`html_sanitized` 的 `[data-oj-pd-raw]` 全部替换（`enh=0, md=4`）而 `plain` 原样保留（`plain=1`）；在 `MARKDOWN_MALICIOUS` 原始 HTML 块后补充空行，避免 CommonMark Type 6 HTML 块吞并 `![题面相对图片](./pic.png)`。
   - **B6 PDF 懒加载与 320px `data-label` 断言**：PDF 测试节 `margin-top` 从 `2400px` 提至 `4000px` 并在启用 JS 用例前重置 `state.pdfHits = 0`（`pdfHits: 0 -> 1`）；320px 卡片标签检查明确指向 `td[data-col="problem_id"]`（`label="题号"`）。
3. **文档与台账同步**：
   - 更新 [`docs/w0-baseline/18-w2-acceptance-audit.md`](../../docs/w0-baseline/18-w2-acceptance-audit.md) §10、[`docs/frontend-modernization-batches.md`](../../docs/frontend-modernization-batches.md) §5/§8、[`docs/w0-baseline/README.md`](../../docs/w0-baseline/README.md) §1。

## 三、最终验证结果（全部实测）

| 验证项 | 范围 / 命令 | 结果 |
|---|---|---|
| B5 / B6 PHP 契约单测 | `php docs/w0-baseline/scripts/verify-b5.php` / `verify-b6.php` | **57 PASS / 0 FAIL** · **67 PASS / 0 FAIL** |
| 前端工程全门禁 | `typecheck` / `lint` / `stylelint` / `format:check` / `vitest` | **全绿**（单测 11 文件 **69 PASS**） |
| 前端构建与产物预算 | `vite build` + `node scripts/check-bundle.mjs` | **PASS**：初始 JS raw 80,805 B / gzip 32,119 B；6 个产物 raw **91,978 B ≤ 100,352 B** |
| W1 / W2 黑盒 HTTP 验收 | `python3 docs/w0-baseline/scripts/verify-w1.py` / `verify-w2.py` | **56 PASS / 0 FAIL** · **62 PASS / 0 FAIL** |
| G2 判定证据一致性 | `python3 docs/w0-baseline/scripts/g2-relative-check.py` | **`[C]` 产物预算 PASS（91,978 B）**；`G2` 保持分支 2 有条件放行 |
| W2 真实 Chromium 验收 | `node scripts/verify-w2-browser.mjs` | **28 PASS / 0 FAIL**（`pageerror=0`、`innerHTML=0`、320px `scrollWidth=320`、MathJax `CLS=0.0000`），归档 `2026-11-21-w2-browser-verification.txt` |

## 四、遗留问题与后续建议

1. **受 dev 空题库（V5）限制顺延至 W5 终验的项目（不伪造）**：真实数据库题目下的列表/详情回归、四角色真实 DB 权限矩阵、真实题面公式快照与真实 PDF 文件 HTTP 权限；B11 退场 Semantic UI 后的绝对 LCP 复核与生产全量灰度前置条件保持不变。
2. **版本控制与开关状态**：[`src/web/include/frontend_v2.inc.php`](../../src/web/include/frontend_v2.inc.php) 仍显式全关；全部 W2 代码、构建产物、验收归档与文档均在工作区待用户授权后统一 `git add`/提交；四个安装/卸载脚本继续保持零新增改动（`install.sh` 历史 `M` 未触碰）。
3. **下一阶段准备**：W2 阶段可收口，后续可按用户指令推进 W2 提交入库或开启 W3（B7 榜单 / B8 用户中心）实施。
