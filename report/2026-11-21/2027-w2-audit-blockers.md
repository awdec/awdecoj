# 工作报告 · W2 阶段复核与阻断排查（2026-11-21 20:27）

## 一、任务目标

响应用户「继续完善落实 W2 阶段的工作」，对当前工作区已落地的 W2（B5 题目列表 / B6 题目详情）以及新增未收口的 [`verify-w2-browser.mjs`](../../src/web/frontend/scripts/verify-w2-browser.mjs) 进行实测复核与代码走查。

## 二、环境受阻说明（未绕过沙箱边界）

当前会话运行在 `antigravity-cli` snap 严格沙箱（`SNAP_INSTANCE_NAME=antigravity-cli`）内，受挂载命名空间与 AppArmor 限制：

- `node` / `npm` 不可访问（`NVM_BIN=/home/awdec/.nvm/versions/node/v20.20.2/bin` 目录 `Permission denied`）；
- `php` CLI 不可用（`/usr/bin/php*` 在 snap 容器内不存在）；
- `/snap/bin/chromium` 不可访问。

因此本轮**无法执行**：`verify-w2-browser.mjs`、`npm run typecheck/lint/stylelint/format:check/test/build/check:bundle`、`php -l`、`verify-b5.php` 与 `verify-b6.php`。遵循 `AGENTS.md`（PHP 改动须跑 `php -l`，未验证不得伪造通过）与环境边界原则，本轮未对 PHP / TS 运行时代码及构建产物作无法验证的盲改。

## 三、本轮可执行的实测结果

在沙箱内可用的 `python3` 与在线 dev 实例（`http://127.0.0.1:8080`）上实际执行了以下检查：

| 检查项 | 命令 | 结果 | 说明 |
|---|---|---|---|
| W2 黑盒 HTTP 验收 | `python3 docs/w0-baseline/scripts/verify-w2.py` | **62 PASS / 0 FAIL** | 在线 dev 实测；覆盖 T1 开关全关零差异、T2/T3 灰度注入与 `no-store`、T4/T5 API 契约、T6 PDF 边界与回滚、T7 产物内容校验；`frontend_v2.inc.php` 已由脚本恢复全关 |
| 监控告警演练 | `python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest` | **3/3 PASS** | CASE1–CASE3 均通过 |
| G2 判定证据一致性 | `python3 docs/w0-baseline/scripts/g2-relative-check.py` | **`[C]` FAIL（101,037 B > 100,352 B）** | 暴露严重回归：脚本重新把 G2 判回「未放行」，且导致 CI `G2 judgement evidence consistency` 断言失败。检查后已用 `git checkout -- docs/w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt` 还原原归档 |

## 四、排查发现的 W2 具体缺陷与未闭环项

1. **【严重 / 阻断 CI】产物实际超出 98 KiB 上限，`check-bundle.mjs` 漏算共享 chunk**
   - `src/web/static/app/manifest.json` 当前引用的 6 个产物实际 raw 合计 **101,037 B**（超出 `98 KiB = 100,352 B` 上限 **685 B**）：
     - `assets/home-DcSCrfcj.js`（67,701 B）+ `assets/home-D8QmpTqu.css`（7,082 B）+ `assets/problem-CfeUnbNA.js`（4,661 B）+ `assets/problemset-BoWuzOkd.js`（6,380 B）+ `assets/telemetry-D_9oEcRX.css`（4,286 B）+ `assets/telemetry-uXaQu1hY.js`（10,927 B）。
   - [`src/web/frontend/scripts/check-bundle.mjs`](../../src/web/frontend/scripts/check-bundle.mjs#L55-L71) 的 `collect()` 沿 `imports` 递归时只收集了 `css` 字段，**漏算了共享 chunk 本身的 `file`（`_telemetry-uXaQu1hY.js`，10,927 B）**，导致此前错误报告 `raw 90,110 B ≤ 100,352 B`；而 [`g2-relative-check.py`](../../docs/w0-baseline/scripts/g2-relative-check.py#L186-L195) 会统计所有 `manifest` 条目的 `file`，实测判为 FAIL，连带破坏 `.github/workflows/frontend-ci.yml` 第 235 行的 CI 门禁。

2. **B5 [`src/web/frontend/src/app/problemset.ts`](../../src/web/frontend/src/app/problemset.ts) 交互与对齐缺陷**
   - **滚动恢复位置写错历史条目**（第 278–283 行）：`load(params, true)` 在 `pushState` 前未通过 `history.replaceState` 把当前 `window.scrollY` 写回当前页面条目，而是把 `prevScroll` 写入了新 `pushState` 的条目，导致真实浏览中点击分页后按浏览器「返回」时读到的是旧页面的初始 `ojPlScroll`（`0`）。（`verify-w2-browser.mjs` 第 608–611 行曾手动调用 `replaceState` 才绕过该问题。）
   - **清空 / 前进后退未同步表单输入框**：点击 `clear`（第 319–322 行）或触发 `popstate`（第 344–350 行）后，只更新了列表与 URL，未回填或清空 `title` / `algorithm` / `source` 输入框的值。
   - **缺少标签显隐开关**：分批计划 §5 B5 第 2 项及旧模板 [`theme/problem/problemset.php`](../../src/web/theme/problem/problemset.php#L44-L70) 均包含 `show_tag` 标签显隐开关（`localStorage` 持久化），当前 [`problemset_v2.php`](../../src/web/theme/problem/problemset_v2.php) 与 `problemset.ts` 未提供。

3. **B6 [`src/web/include/problem_dto.php`](../../src/web/include/problem_dto.php) 比赛模式权限边缘漏洞**
   - 第 246–272 行：当比赛未开始（`start_time > $now`）或 `defunct='Y'` 导致 `$contestRows === []` 时，若 `$OJ_FREE_PRACTICE` 为真或会话中已有 `c{cid}`，第 247 行的 `if` 不满足而不返回 404，同时第 251 行初始化的 `$contestOk = true` 未被置为 `false`，函数会继续执行第 273 行 SQL 并返回题目 DTO。
   - 此外，[`src/web/api/v1/problem.php`](../../src/web/api/v1/problem.php) 仍未经过 `contest-check.php` 把关（`18-w2-acceptance-audit.md` 已登记：缺少 subnet、密码、个人限时赛校验）。

4. **B6 [`src/web/theme/problem/problem_v2.php`](../../src/web/theme/problem/problem_v2.php) 操作按钮遗漏**
   - 第 210–218 行比赛模式下未渲染旧模板 [`theme/problem/problem.php`](../../src/web/theme/problem/problem.php#L117-L119) 中针对 `source_browser` / `administrator` 的「全局提交记录」入口（DTO 中已有 `permissions.can_view_source`）。

5. **浏览器验收未执行**
   - [`src/web/frontend/scripts/verify-w2-browser.mjs`](../../src/web/frontend/scripts/verify-w2-browser.mjs) 尚未运行，目标证据 `docs/w0-baseline/baseline-data/2026-11-21-w2-browser-verification.txt` 尚未生成。

## 五、改动与验证状态

- **本轮改动**：仅新增本工作报告 `report/2026-11-21/2027-w2-audit-blockers.md`；未修改任何运行时代码、安装/卸载脚本或灰度开关；未执行任何 `git` 写操作（注：`verify-w2.py` 刷新了未跟踪的 `docs/w0-baseline/baseline-data/2026-11-21-w2-verification.txt`）。
- **建议后续处理（需在可访问 `node` / `php` / `chromium` 的宿主机环境执行）**：
  1. 修复 `check-bundle.mjs` 使其计入 `imports` 链上的共享 JS chunk，并将前端总产物 raw 瘦身至少 685 B（压回 ≤ 100,352 B）后重新 `npm run build` 并复跑 `g2-relative-check.py` 与 `verify-w2.py`。
  2. 修复 `problemset.ts`（`replaceState` 滚动保存、表单同步、`show_tag`）、`problem_dto.php`（`$contestRows === []` 置 `$contestOk = false` 及 `contest-check.php` 对齐方案）、`problem_v2.php`（比赛模式全局提交记录按钮）。
  3. 在宿主机运行 `php -l`、`verify-b5.php`、`verify-b6.php`、前端全门禁与 `node scripts/verify-w2-browser.mjs` 生成真实 Chromium 验收证据后再更新 `18-w2-acceptance-audit.md` 与批次台账。
