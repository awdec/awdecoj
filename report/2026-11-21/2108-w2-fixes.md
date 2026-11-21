# 工作报告 · W2 阶段问题修复（2026-11-21 21:08）

## 一、任务目标

根据项目所有者「修复」指令，针对 [`2027-w2-audit-blockers.md`](2027-w2-audit-blockers.md) 排查出的 W2（B5/B6）与构建产物门禁问题进行代码修复，并整理出需在宿主机环境（具备 `node`/`php`/`chromium`）补齐的构建与验证步骤。

## 二、所做改动（10 个文件）

| # | 文件 | 改动说明 |
|---|---|---|
| 1 | `src/web/frontend/vite.config.ts` | 改为函数式配置：`command === 'build'` 时注入 `define: { __VUE_OPTIONS_API__: false }` 裁剪未使用的 Vue Options API 运行时（`vitest`/`storybook` 不受影响），并设置 `build.target: 'es2022'` 对齐 `tsconfig.json`，削减产物以守住 98 KiB 预算 |
| 2 | `src/web/frontend/scripts/check-bundle.mjs` | 修复 `collect()` 沿 `imports` 递归时漏算共享 chunk 本身 `file`（如 `_telemetry-*.js`）与 `assets` 的缺陷，使体积统计口径与 `g2-relative-check.py` 完全一致 |
| 3 | `src/web/frontend/src/features/home/home.css` | 去除已被 `tokens.css` 定义的冗余 `var(--oj-*, fallback)` 兜底参数，进一步压缩 CSS 体积 |
| 4 | `src/web/theme/problem/problemset_v2.php` | 补充 `.oj-problemset[data-hide-tags="1"] .oj-pl-tags { display: none; }` 样式与 `[data-oj-pl-show-tags]` 标签显隐复选框，对齐旧列表 `show_tag` 交互与分批计划 §5 B5 |
| 5 | `src/web/frontend/src/app/problemset.ts` | ① 在 `load(..., true)` `pushState` 前先用 `history.replaceState` 将 `window.scrollY` 写回当前历史条目（修复真实浏览返回时滚动位置丢失）；② 新增 `syncForm()`，在点击 `clear` / `emptyClear` 与 `popstate` 时同步更新/清空表单输入框；③ 接入 `[data-oj-pl-show-tags]` 与 `localStorage('show_tag')` 持久化；④ 移除未使用的 `initial` `JSON.parse` 与冗余 `endpoint` 配置 |
| 6 | `src/web/include/problem_dto.php` | ① 修复比赛模式下 `$contestRows` 为空（不存在/未开始/禁用）时在 `$OJ_FREE_PRACTICE` 或 `c{cid}` 会话下未置 `$contestOk = false` 的 fail-open 漏洞；② 先确认比赛存在，再补充 `in_subnet_of_contest()` 子网校验（避免不存在比赛因 `in_subnet_of_contest()` 返回 `null` 误报 403）、`privilege` 表 `c{cid}` 邀请查询、个人限时赛（`loginlog`）只读到期校验 |
| 7 | `src/web/api/v1/problem.php` | 引入 `include/curl.php` 以支持个人限时赛 `getPartByMark()` 解析，并同步更新头注释说明（仍留给页面入口 `contest-check.php` 处理 POST 密码与首次 `loginlog` 写入） |
| 8 | `src/web/theme/problem/problem_v2.php` | 比赛模式下补充 `can_view_source` 权限对应的「全局提交记录」按钮，并将「本场提交记录」链接的 `problem_id` 参数从整数 `(int) $contest['pid']` 修正为 `urlencode($pidLabel)`（匹配 `pages/submission/status.php` 的 `array_search($problem_id, $PID)`） |
| 9 | `docs/w0-baseline/scripts/verify-b5.php`、`verify-b6.php` | 增补 `check-bundle.mjs`、`show_tag` / `replaceState` / `syncForm`、比赛模式子网/邀请/限时赛及 `problem_v2.php` 按钮与参数的静态契约断言 |
| 10 | `src/web/frontend/scripts/verify-w2-browser.mjs` | 改为从 `static/app/manifest.json` 动态读取产物路径（不再硬编码旧 hash）；移除手动 `replaceState` 绕过，直接以真实滚动 + `goBack()` 验证滚动恢复；新增清除筛选输入框同步与 `show_tag` 显隐持久化用例 |

## 三、本轮可执行的验证结果

| 验证项 | 结果 | 备注 |
|---|---|---|
| `python3 docs/w0-baseline/scripts/verify-w2.py` | **62 PASS / 0 FAIL** | 在线 dev `http://127.0.0.1:8080` 实测；`problemset_v2.php` 已响应新模板；`frontend_v2.inc.php` 已恢复全关 |
| `curl http://127.0.0.1:8080/api/v1/problem.php?cid=99999&pid=0` | **404 `NOT_FOUND`** | 实测确认 PHP-FPM 解析无错误，且修复「先查比赛存在性再查子网」后不存在比赛正确返回 404（此前初版曾误报 403） |
| `curl http://127.0.0.1:8080/api/v1/problem.php?id=1000` | **404 `NOT_FOUND`** | 练习模式响应正常 |
| 前端修改文件行宽检查（Python） | **0 行超 100 字符** | 仅校验 `vite.config.ts` / `check-bundle.mjs` / `problemset.ts`（`verify-w2-browser.mjs` 原有夹具 HTML 模板字符串除外） |

## 四、受当前环境阻断、待在宿主机补齐的验证与构建

当前 `antigravity-cli` snap 沙箱仍无法访问 `node`/`npm`、`php` CLI 与 `/snap/bin/chromium`。因此**以下项目尚未执行**，且 `src/web/static/app/` 内仍是上一轮构建产物（未随本次 `problemset.ts` / `vite.config.ts` / `home.css` 改动重建）：

1. 在宿主机运行 PHP 语法与契约单测：
   - `php -l` 检查本次修改的 6 个 PHP 文件（`problem_dto.php`、`api/v1/problem.php`、`problem_v2.php`、`problemset_v2.php`、`verify-b5.php`、`verify-b6.php`）；
   - `php docs/w0-baseline/scripts/verify-b5.php && php docs/w0-baseline/scripts/verify-b6.php`。
2. 在宿主机 `src/web/frontend/` 重建产物并跑全门禁与浏览器验收：
   - `npm run format`（如 Prettier 有微调）→ `npm run typecheck && npm run lint && npm run stylelint && npm run format:check && npm test && npm run build && npm run check:bundle`；
   - `node scripts/verify-w2-browser.mjs` 生成真实 Chromium 验收归档。
3. 在宿主机复跑依赖构建产物与 dev 的收口检查：
   - `python3 docs/w0-baseline/scripts/verify-w2.py`、`python3 docs/w0-baseline/scripts/verify-w1.py`；
   - `python3 docs/w0-baseline/scripts/g2-relative-check.py`（确认 `[C]` 产物预算随新构建转 PASS）。

## 五、边界声明

- 未修改 `deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`（`install.sh` 历史 `M` 未触碰）。
- `src/web/include/frontend_v2.inc.php` 仍显式全关。
- 未执行任何 `git` 写操作，未伪造未运行测试的通过结果。
