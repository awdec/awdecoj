# 工作报告 · W0 / B1 工程底座、灰度框架与验收

- 日期：2026-11-20 22:15
- 阶段：W0 地基波次 · B1（工程底座、manifest loader、开关框架、灰度与回滚框架）
- 用户授权：`帮我评审签认，验证测试后，开始 B1`（2026-11-20 21:24）
- 前置：B0 已评审签认归档，D1–D8 已书面定型（见 `docs/w0-baseline/11-review-signoff.md`）

---

## 1. 任务目标

按 `docs/frontend-modernization-batches.md` §5 B1 与 `docs/w0-baseline/09-decision-record.md` 的 D1–D8，落地「可复现构建 + 一键回退」的框架，且 **B1 上线后线上行为完全不变**（开关全关）。本次会话承接 B0 签认与开工，完成 B1 实现、排错、验收、文档与归档。

## 2. 范围与约束

- In：构建链、产物规则、manifest loader、页面级开关、静默降级与遥测骨架、CI 门禁、公共壳最小注入、部署/回滚文档。
- Out：不写页面组件、不新增业务 API、不改现有模板外观、不删除旧全局脚本。
- **硬约束**：`deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh` 默认冻结，用户未人为指定，B1 全程零改动。
- G1 门禁三项：构建可复现、开关全关时线上零变化、回滚手册演练通过；签认人为项目所有者（用户）。

---

## 3. 所做改动

### 3.1 前端工程底座（新增 `src/web/frontend/`）

| 文件 | 内容 |
|---|---|
| `package.json` / `package-lock.json` | Vue 3.5 / Vite 5 / Vitest 2 / vue-tsc 2 / ESLint / Stylelint / Prettier；Node ≥22；`npm ci` 固化精确版本 |
| `vite.config.ts` | 3 入口（home/problemset/problem）、`manifest.json`、内容 hash、`emptyOutDir: false` |
| `tsconfig.json` / `eslint.config.mjs` / `.stylelintrc.json` / `.prettierrc.json` / `.prettierignore` | 严格类型与三类 lint/格式门禁 |
| `src/styles/tokens.css` | `.oj-v2` 作用域语义令牌（浅/深主题），不应用到现有元素 |
| `src/app/bootstrap.ts` + 3 个入口 + `__tests__/bootstrap.test.ts` | 纯函数入口标记，不挂载组件、无 DOM 副作用；Vitest 3 例 |
| `scripts/check-bundle.mjs` | manifest / hash / 产物存在 / gzip 体积预算 / `imports` 链 CSS 收集 |
| `README.md` | 命令、产物约定、预算、脚本冻结策略 |
| `.github/workflows/frontend-ci.yml` | Ubuntu + Node 22：`npm ci` → 类型/lint/style/format/test → build → check:bundle → PHP 语法 + PHP 单测 |

### 3.2 PHP 侧与公共壳

| 文件 | 内容 |
|---|---|
| `src/web/include/frontend_v2.php`（新增） | `frontend_v2_page_key()` / `config()` / `enabled()` / `prepare()` / `manifest()` / `entry()` / `head()` / `mount()` / `telemetry()`；静默降级、路径穿越防护、`unset($GLOBALS['cache_file'])` |
| `src/web/include/frontend_v2.inc.php.example`（新增） | 默认全关的开关模板；真实配置不入库 |
| `src/web/theme/header.php`（改） | `require_once` + `frontend_v2_prepare()`；`css.php` 后 `frontend_v2_head()` |
| `src/web/theme/footer.php`（改） | `js.php` 后 `frontend_v2_mount()`；**不触碰 session iframe 与 `#csrf`**（D6） |
| `.gitignore`（改） | 忽略 `node_modules/`、`vite.config.ts.timestamp-*.mjs`、真实开关配置 |
| `src/web/static/app/manifest.json` + `assets/*`（构建产物） | 3 入口 manifest、4 个 hash 资源；新增资源 raw 2,513 B |

### 3.3 验收脚本与实测归档（`docs/w0-baseline/`）

| 文件 | 内容 |
|---|---|
| `scripts/verify-b1.py` | 黑盒 HTTP 验收 T1–T6；本次修正 `normalize()` |
| `scripts/verify-b1-php.php` | 10 场景独立进程确定性单测（本次新增批量 runner 前已存在） |
| `scripts/verify-b1-php.sh`（新增） | 批量拉起 10 场景、汇总断言、归档 |
| `baseline-data/2026-11-20-b1-verification.txt` | 黑盒 26 PASS / 0 FAIL |
| `baseline-data/2026-11-20-b1-php-tests.txt` | 10 场景 / 37 断言全 PASS |
| `baseline-data/2026-11-20-b1-reproducible-build.txt` | 干净环境构建逐字节一致性证据 |
| `pre-b1-html/*.html` | 改动前 3 页 HTML 基线（G1 对比基准） |

### 3.4 文档

| 文件 | 改动 |
|---|---|
| `docs/deployment.md` | 新增「前端构建产物（B1 起）」章节；补入 `static/app/` 与 `node_modules/` 同步口径，显式 `--include` 规则标为冻结待指定 |
| `docs/development-instance.md` | 「日常开发」新增前端工程/产物/开关配置/验收命令小节 |
| `docs/w0-baseline/10-rollback-drill.md` | v1 预演版 → **v2 可执行版**：S1–S7 实演练、四类故障实际命令、G1 三项自验结论、遗留项 |
| `docs/frontend-modernization-batches.md` | §8 B1 台账回填（状态「待门禁签认」、指标、回滚演练、验收回填段）；状态枚举补「待门禁签认」 |
| `docs/w0-baseline/README.md` | 资产清单补 B1 验收脚本与 3 份实测归档；10 标 v2；§2 补 B1 复测命令 |
| `README.md` | 「注意」补前端工程与开关配置；相关文档补 2 条链接 |
| `src/web/frontend/README.md` | 修正产物表 `emptyOutDir: false` 描述 |
| `.github/workflows/frontend-ci.yml` | paths 触发补 `.example` 与 PHP 单测脚本；新增 PHP 单测步骤与 `bash -n` 校验 |

---

## 4. 关键技术决策与问题修复

1. **Vite 共享 CSS 通过 `imports` 间接引用**：`problem` / `problemset` 的 manifest 无 `css` 字段，只有 `imports: ["src/app/home.ts"]`。PHP `frontend_v2_entry()` 与 `check-bundle.mjs` 均改为沿 `imports` 链递归收集 CSS，否则灰度页加载 JS 却缺样式。
2. **HTTP `no-store` 与 PHP 服务端共享缓存是两层**：`cache_start.php` 设置的 `$GLOBALS['cache_file']` 会被 `cache_end.php` 写入 APCu/memcache。`frontend_v2_prepare()` 除声明 `private, no-store` 外，还 `unset($GLOBALS['cache_file'])`，阻断命中页写共享键；不改 `cache_start.php`（P7 顺延 B3）。
3. **`emptyOutDir: false`**：既避免受限环境批量删除保护，又保留上一版 hash 产物以支持 R3 回滚。
4. **manifest 失败静默降级（D4）**：缺失/损坏/入口缺失/路径穿越/产物缺失一律零输出，只渲染旧模板；遥测只记 `page`/`version`/`request_id`/`ua`/context。
5. **`T1 home 零差异` 假阴性（本次会话修复）**：首页模板并不以 `</html>` 收尾（结束标签在正文中部），`cache_end.php` 的 `<!--not cached-->` 后多带 1 个换行。`verify-b1.py` 的 `normalize()` 从「只处理 `</html>` 后尾空白」改为「剥离注释后统一去掉响应末尾连续空白」，与 B0 `measure-baseline.sh` 的「≤3 字节且缓存标记不同 = 确定性差异」口径一致。修复后黑盒验收 **26 PASS / 0 FAIL**。
6. **PHP 单测调用方式**：`verify-b1-php.php` 为单场景单进程（内部 static 缓存），直接无参运行会报 `unknown scenario`。新增 `verify-b1-php.sh` 批量 runner 并纳入 CI。
7. **干净环境构建复现**：此前在仓库内 `npm ci` 因 npm 自清理 `node_modules` 触发 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`，并产生过一次「假通过」。本次改为 `rsync` 源码到独立空目录 `/home/awdec/.b1-repro-check/`，全新目录执行 `npm ci`（278 包）与 `npm run build`，不依赖任何删除动作，manifest 与 4 个 hash 产物**逐字节一致**。

---

## 5. 验证方式与结果

| 项 | 命令 | 结果 |
|---|---|---|
| 前端全门禁 | `typecheck` `lint` `stylelint` `format:check` `test` `build` `check:bundle` | **7/7 PASS** |
| PHP 语法 | `php -l` × 5 文件（`frontend_v2.php`、`.example`、`header.php`、`footer.php`、`verify-b1-php.php`） | **5/5 OK** |
| PHP 侧单测 | `PHP_BIN=/usr/bin/php bash docs/w0-baseline/scripts/verify-b1-php.sh` | **10 场景 / 37 断言全 PASS** |
| 黑盒验收 | `/usr/bin/python3 docs/w0-baseline/scripts/verify-b1.py` | **26 PASS / 0 FAIL** |
| 构建可复现 | 独立空目录 `npm ci` + `npm run build` + `cmp` | **PASS（逐字节一致）** |
| 文档链接 | 扫描 26 个 md / 58 个相对链接 | **PASS 全部有效** |
| 产物预算 | `check-bundle`：初始 JS raw 57 B / gzip 117 B；新增资源 raw 2,513 B | 远低于 170 KiB / 98 KiB 预算 |

黑盒细项：T1 三页零差异 + 无注入 + 无灰度缓存头；T2 manifest 3 入口 + 4 资源全部 200 非空；T3 后台两页冒烟；T4 灰度注入 JS+CSS、`private, no-store, max-age=0`、按页面隔离、共享键未串页；T5 损坏 manifest 零注入且页面完整；T6 连续 3 次首页无注入 + 3 页回到基线。

## 6. 零安装/卸载脚本改动核查

`git diff --stat -- deploy.sh install.sh uninstall.sh uninstall-full.sh` 显示 `install.sh` 有 10 插入 / 2 删除。核查结论：

- 该改动 mtime 为 **2026-11-20 19:11**，早于冻结规则落地（AGENTS.md 21:18）与 B1 开工（21:34）。
- 内容为 11-18 五百人压测调优（`pm.start_servers/min_spare/max_spare`、`worker_connections 4096`）、`build_core()` 的 ETXTBSY 修复、cron 由 `settle.php` 换为 `status-count-warm.php`，与 B1 前端重构无关，属**工作区历史未提交改动**。
- 按冻结约定 **不修改、不回滚**，仅在此登记；建议项目所有者确认该批历史改动的归属与提交计划。

本次 B1 会话对上述四个脚本**零改动**。

## 7. 遗留问题与后续建议

| # | 事项 | 归属 | 建议 |
|---|---|---|---|
| 1 | **G1 门禁待项目所有者书面签认** | 立即 | 三项自验均 PASS（第 3 项带 S5 冻结遗留），但签认前 **W1（B2/B3）不得开工**；建议在 `11-review-signoff.md` §7 签认栏补签 |
| 2 | L4：S5 dev 完整 `install.sh` rsync 演练、D2 显式 `--include` 规则 | 待用户人为指定 | 安装/卸载脚本默认冻结，未获指定不实施 |
| 3 | L7：灰度命中页可能先读到旧共享缓存（时序降级） | B3 | 页面完整、无注入，已在 T4 判为「完整旧模板」；P7 整改时一并评估 |
| 4 | L8：真实「两版产物切换」回滚未演练 | B2/B3 | B1 仅一版产物，S4 只做设计验证；多版产物出现后补演 |
| 5 | V4 / V5 / P7 | B3 前置 | dev 301 兼容层、dev 造数、`cache_start.php` XFF 独立安全评审；见 `11-review-signoff.md` §5 条件 A/B/C |
| 6 | Web Vitals（LCP/INP/CLS）未采集 | B3/G2 | 需真实数据规模与浏览器环境 |
| 7 | `eslint@9.39.5` deprecated 警告 | 后续 | 非阻断，已登记；升级需单独回归 |
| 8 | `install.sh` 历史未提交改动（见 §6） | 项目所有者 | 确认归属后决定是否提交 |

## 8. 交付物与证据索引

- 索引：`docs/w0-baseline/README.md`、`src/web/frontend/README.md`
- 台账：`docs/frontend-modernization-batches.md` §8（B1 行 + 验收回填）
- 回滚：`docs/w0-baseline/10-rollback-drill.md`（v2）
- 实测：`docs/w0-baseline/baseline-data/2026-11-20-b1-{verification,php-tests,reproducible-build}.txt`
- 验收脚本：`docs/w0-baseline/scripts/verify-b1.py`、`verify-b1-php.php`、`verify-b1-php.sh`
- CI：`.github/workflows/frontend-ci.yml`
