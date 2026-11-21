# W1 阶段收尾工作报告

- 日期：2026-11-21
- 任务：`@scene#16:"网站开发" 继续没有完成的 W1 阶段内容`
- 执行范围：W1（B2 设计系统与公共壳基础 / B3 首页竖切 / B4 判题状态 DTO）的**收尾闭环**，不含 W2 及以后批次
- 前置事实：项目所有者于 2026-11-21 08:08 书面签认 G1 硬门禁（[11 §8](../../docs/w0-baseline/11-review-signoff.md)），W1 已解锁；上个会话已落盘 W1 全部实现代码与验证脚本，但在「跑验收 / 归档 / 回填台账 / 写报告」之前中断

---

## 1. 盘点结论：W1 到底差什么

对 `docs/w0-baseline/README.md` 的声明与实际文件系统逐一核对后，确认上个会话中断在以下步骤：

| 项 | 上个会话状态 | 本轮处置 |
|---|---|---|
| B2/B3/B4 实现代码（`api/v1/` 4 端点、`home_dto.php`、`submission_dto.php`、`index_v2.php`、前端岛屿与轮询样板） | ✅ 已落盘 | 复核确认完整，未重写 |
| `verify-b3.php` / `verify-b4.php` / `verify-w1.py` | ✅ 已落盘 | 补强 `verify-w1.py` |
| 前端 `format:check` | ❌ 7 个文件 Prettier 失败（CI 会红） | `npm run format` 归一 |
| **前端构建产物 `static/app/`** | ❌ **仍是 B1 占位版**：`home-BvY4pOua.js` 仅 1 B、`problemset/problem` JS 仅 28 B，时间戳 2026-11-20 22:20 | **`npm run build` 重建**，W1 岛屿首次真正进入产物 |
| 黑盒验收能否发现产物问题 | ❌ 旧 `verify-w1.py` 只验证「注入了 .js/.css 路径」，不验证内容，占位产物也会全 PASS | 新增 **T7 产物内容有效性** |
| W1 实测证据归档 | ❌ README 引用的 `2026-11-21-w1-verification.txt` 等均不存在 | 补齐 4 份归档 |
| `report/2026-11-21/` 工作报告 | ❌ 目录不存在 | 本报告 |
| §8 执行台账 B2/B3/B4 | 「进行中 / 待验收」 | 回填为「已归档」+ 实测指标 + 遗留 |
| L8（S4 真实两版产物切换） | 未演练，触发前提「多版产物」未成立 | 重建产物后**补做并闭环** |
| CI 工作流 | 仍停留在 B1 范围（paths / php -l / 单测均未含 W1） | 纳入 W1 文件与 B3/B4 契约单测 |
| 4 份架构/部署文档、frontend README | 停留在 B1 或完全未提 W1 | 同步补充 |

> **最关键的一条**：W1 源码写完了但从未 `npm run build`，灰度首页注入的是 1 字节空 JS，Vue 交互岛屿（轮播、倒计时、减少动态效果）实际未生效。这是本轮修复的核心缺陷，而非单纯的文档收尾。

---

## 2. 本轮改动清单

### 2.1 实现修复

| 文件 | 改动 |
|---|---|
| `src/web/frontend/src/lib/{motion,tokens,verdicts}.ts`、`src/styles/motion.css`、`src/lib/__tests__/{countdown,pagination,verdicts}.test.ts` | `npm run format` 归一（7 文件），修复 CI 强制的 `format:check`；纯格式，无语义改动 |
| `src/web/static/app/manifest.json`、`assets/home-D9KjCSTq.js`(67,483 B)、`home-D8QmpTqu.css`(7,082 B)、`problem-D_9oEcRX.css`(4,286 B)、`problemset-DjLEqFkE.js`、`problem-VZgCdMbP.js` | **重建 W1 产物**；B1 旧 hash 文件按 `emptyOutDir: false` 保留供回滚 |
| `docs/w0-baseline/scripts/verify-w1.py` | 新增 T7：真实 GET 灰度页注入的 JS/CSS，校验 200、非空、含 `frontend-v2-root` / 轮播 / 倒计时 / `.oj-v2`；文件头说明同步 |

### 2.2 新增验证脚本与实测归档

| 文件 | 说明 |
|---|---|
| `docs/w0-baseline/scripts/rollback-s4-drill.py` | W1 / L8 的 S4 真实两版产物切换演练；临时替换 manifest 与开关配置，`finally` 一律恢复 |
| `docs/w0-baseline/baseline-data/2026-11-20-b1-manifest.json` | B1 产物 manifest 快照，供 S4 演练复现「切回上一稳定版本」 |
| `…/2026-11-21-w1-verification.txt` | 黑盒验收 **56 PASS / 0 FAIL**（T1–T7） |
| `…/2026-11-21-w1-php-contracts.txt` | PHP 语法 13 文件 + B3 44 / B4 64 契约单测 |
| `…/2026-11-21-w1-frontend-gates.txt` | 前端全门禁、单测 51、两次 build 复现、体积预算 |
| `…/2026-11-21-w1-s4-rollback-drill.txt` | S4 真实切换 **20 PASS / 0 FAIL** |

### 2.3 CI 与文档同步

| 文件 | 改动 |
|---|---|
| `.github/workflows/frontend-ci.yml` | paths 纳入 W1 的 `api/v1/`、`home_dto.php`、`submission_dto.php`、`index.php`、`index_v2.php` 等；PHP 语法检查扩到 16 个文件；新增 `W1 contract tests`（verify-b3/b4）；步骤数 7 → 9 |
| `src/web/frontend/README.md` | 标题由「W0 / B1」改为「W0 / B1 · W1 扩展」；更新入口现状（home 已是真实岛屿）、产物必须与源码同步的警告、W1 实测体积与黑盒脚本 |
| `docs/deployment.md` | 新增「W1 服务端 DTO 与新版首页模板」表（4 个文件）、页面级开关、产物同步要求、回滚与未闭环验收项 |
| `docs/technology-architecture.md` | 新增「渐进式前端重构层（W0 / W1 起）」整节：构建期工程 / 静态产物 / PHP 门面 / 开关 / 缓存隔离 / JSON API / DTO 层 / 新版模板 / 交互岛屿 |
| `docs/web-php-files.md` | 新增「渐进式前端重构新增文件」表（12 项），含 `static/app/`、`frontend/`、DTO、v1 端点、`index_v2.php` |
| `README.md`（根） | 补 W1 已落地内容与「源码改动后须重新 build」提示 |
| `docs/development-instance.md` | W1 验收命令补 `rollback-s4-drill.py`；补产物重建要求与 T7 说明 |

### 2.4 台账与遗留项登记

| 文件 | 改动 |
|---|---|
| `docs/frontend-modernization-batches.md` §8 | B2/B3/B4 由「进行中」→「已归档」，回填实测指标；新增「2026-11-21 W1 收尾回填」段落 |
| `docs/w0-baseline/README.md` | 头部、§1 资产清单（+6 项）、§2 复测方法（+第 8 项 S4 与 T7 提示）、§6 W1 收尾结论全面更新 |
| `docs/w0-baseline/10-rollback-drill.md` | 头部、§1 第 1 点、§4 S4 行、§6 尾注、§7 第二段演练记录、§8 L8 行——登记 **L8 已闭环**，B1 原始 S1–S7 记录不追溯改写 |
| `docs/w0-baseline/11-review-signoff.md` §6 | L8 标记闭环；新增 **L10**（B2 范围差距）与 **G2 未达标** |
| `docs/w0-baseline/12-w1-precondition-review.md` §5 | L8 标记闭环；新增 L10、G2 |

---

## 3. 验证方式与结果

| # | 验证 | 命令 / 依据 | 结果 |
|---|---|---|---|
| 1 | PHP 语法（W1 全部 13 文件） | `php -l` | 全部 `No syntax errors detected` |
| 2 | B3 首页/会话 DTO 契约 | `php scripts/verify-b3.php` | **44 PASS / 0 FAIL** |
| 3 | B4 状态 DTO / 权限矩阵契约 | `php scripts/verify-b4.php` | **64 PASS / 0 FAIL** |
| 4 | 前端门禁 | `typecheck` / `lint` / `stylelint` / `format:check` | 全部 EXIT=0（format 修复后复跑） |
| 5 | 前端单测 | `npm test`（Vitest） | **9 文件 / 51 PASS** |
| 6 | 构建复现 | `npm run build` × 2 | 两次 hash 一致（`home-D9KjCSTq.js` 等），✓ built in ~0.6s |
| 7 | 体积预算 | `npm run check:bundle` | 初始 JS gzip 26,749 B ≤ 170 KiB；新增资源 raw 78,883 B ≤ 98 KiB；5 个产物齐全 |
| 8 | W1 黑盒 HTTP 验收 | `python3 scripts/verify-w1.py`（dev 8080 在线） | **56 PASS / 0 FAIL**（T1 零变化、T2 灰度、T3 回滚、T4 API 契约、T5 D6/D7、T6 API 独立性、**T7 产物内容**） |
| 9 | S4 真实两版产物切换 | `python3 scripts/rollback-s4-drill.py` | **20 PASS / 0 FAIL**：切回 B1 manifest → 2 个旧资源 200 无 404、首屏可读 → 切回 W1 → 3 个新资源 200 且非空 → 关闭开关回旧首页 → finally 恢复 |
| 10 | 文档链接 | 全库 `.md` 本地链接扫描 | **113 个 / 0 失效** |
| 11 | CI YAML | PyYAML 解析 | jobs=1、steps=9、push paths=17 |
| 12 | 脚本语法 | `python3 -m py_compile` | OK（缓存已清理） |

**状态复核**：临时开关 `frontend_v2.inc.php` 已清理；`static/app/manifest.json` 指向 W1 版 `home-D9KjCSTq.js`；`__pycache__` 已清理；`deploy.sh` / `uninstall.sh` / `uninstall-full.sh` 零改动，`install.sh` 的 `M` 为 2026-11-20 历史改动（早于冻结规则，非本轮引入，不修改、不回滚）。

---

## 4. 遗留问题与后续建议（如实登记，不伪造）

### 4.1 本环境受阻、须 root 运维或独立灰度窗口

| # | 遗留项 | 归属 | 说明 |
|---|---|---|---|
| L1 (V4) | dev 301 兼容层未加载，47 条旧根路径 HTTP 实测未做 | B3/B11 | 规则清单 47 条完整，nginx 配置目录 / error.log / pid 均不可写；命令见 [12 §4.1](../../docs/w0-baseline/12-w1-precondition-review.md) |
| L2 (V5) | dev 无题目/提交数据，M2/M4、端到端判题与压测待测 | B3/G2 | MySQL auth_socket、数据目录不可写、dev 凭据不可读；命令见 [12 §4.2](../../docs/w0-baseline/12-w1-precondition-review.md) |
| L3/L9 (P7) | `cache_start.php` 采信 XFF 的补丁未应用 | B3 灰度窗口 | 独立安全评审已完成：中低风险、不构成跨用户泄露；补丁草案已给出，但「造数后单独验证并灰度」前提未满足，**未落盘** |
| L4/S5 | 安装/卸载脚本同步清单、dev 完整 rsync 演练 | 待用户人为指定 | AGENTS.md 默认冻结，四个脚本本轮零改动 |
| L5 | Web Vitals（LCP/INP/CLS p75）未采集 | B3/G2 | 依赖 V5 造数与浏览器环境 |
| — | 真实「两版产物切换」回滚 L8 | ~~待补~~ **已闭环** | 本轮 S4 真实演练 20 PASS / 0 FAIL |

### 4.2 本轮新登记的两项（重要）

1. **L10 · B2 交付范围差距**：分批计划 §5 B2 要求「完整组件库 + Storybook + 组件级 axe 报告 + 浅/深/减少动态效果视觉回归基线」，而 W1 实际交付为「设计令牌 + 样式 + 工具函数（`src/lib/`）+ 单文件 Vue 首页岛屿」。功能上首页竖切已闭环，但**全库未找到任何范围裁剪的书面决定**（09 / 06 / 08 / 11 仍一致要求完整交付）。本轮不临时补造、不伪称完成，如实登记；建议 W2 开工前由项目所有者评审三选一：**补齐 / 书面裁剪并同步修订 06/08/B2 验收口径 / 明确顺延批次**。
2. **G2 指标门禁未达标**：Web Vitals、真实灰度指标、监控与告警看板均依赖 V5 造数或独立灰度窗口。**G2 未过，W2（B5/B6）不得开工**；台账 B3 行已显式标注。

### 4.3 后续建议（按优先级）

1. 由 root 运维按 [12 §4](../../docs/w0-baseline/12-w1-precondition-review.md) 闭环 V4 / V5 → 重采真实数据规模基线、补 Web Vitals 与端到端判题，再评估 G2。
2. 单独评审 L10（B2 范围），给出书面处置后再启动 W2。
3. P7 补丁在造数完成后单独评审、单独灰度、单独回滚，**不得夹带在其他批次静默应用**。
4. 每次前端源码改动后，CI 中执行 `npm ci && npm run build && npm run check:bundle`，并把 `static/app/` 随发布包同步；`verify-w1.py` T7 与 `rollback-s4-drill.py` 应在灰度窗口复跑。
5. 保持开关默认全关；`/api/v1` 四个端点虽已可用，但线上页面默认仍走旧模板。

---

## 5. 约束遵守声明

- ✅ 未修改 `deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`（AGENTS.md 默认冻结）。
- ✅ 未运行任何安装/卸载脚本，未执行 `src/core/make.sh`。
- ✅ 未触碰数据库、判题数据、`src/web/cache/`、`data/`、上传文件；所有验收为只读 GET，临时开关/manifest 变更均 `finally` 恢复。
- ✅ 未伪造 301 HTTP 实测、造数成果、Web Vitals 数值或端到端判题结论；受阻项全部如实登记。
- ✅ 未启动 W2 或任何后续批次；G1 签认结论未被追溯修改。
- ✅ 页面级开关默认全关，线上行为不变（T1：3 页 HTML 与 W0 基线归一化后逐字节一致）。
- ✅ 本轮所有新增/修改 PHP 通过 `php -l`；新增 Python 脚本通过 `py_compile`；CI YAML 可解析。
