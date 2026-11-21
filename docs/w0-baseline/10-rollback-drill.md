# 10 · 回滚演练手册 v2（B1 可执行版 + W1 S4 补演练）

> 对应分批落地计划 B1 关键任务 6「部署与回滚手册」与 G1 门禁第 3 项。
> v1 为 B0 预演版（[只读自检](baseline-data/2026-11-20-rollback-precheck.txt)）；本版在 B1 落地后补齐 S1–S7 实演练结果。
> 可执行脚本：`scripts/rollback-drill.sh`（前置自检）、`scripts/verify-b1.py`（黑盒验收）、`scripts/verify-b1-php.sh`（PHP 单测）、**`scripts/verify-w1.py`（W1 黑盒验收）**、**`scripts/rollback-s4-drill.py`（W1 真实两版产物切换演练）**。
> 实测归档：`baseline-data/2026-11-20-b1-verification.txt`、`2026-11-20-b1-php-tests.txt`、`2026-11-20-b1-reproducible-build.txt`；**W1 补归档：`2026-11-21-w1-verification.txt`（56 PASS / 0 FAIL）、`2026-11-21-w1-php-contracts.txt`、`2026-11-21-w1-frontend-gates.txt`、`2026-11-21-w1-s4-rollback-drill.txt`（S4，20 PASS / 0 FAIL）**。
> **2026-11-21 W1 收尾**：重建前端产物后 `static/app/assets/` 同时存在 B1 与 W1 两版 hash 资源，L8 的触发前提成立，已用 `rollback-s4-drill.py` 真实演练 S4「切回上一稳定版本 → 验证 → 切回当前版本」，**L8 闭环**。B1 归档的 S1–S7 记录保持原样，不追溯改写。

---

## 1. 版本定位与诚实声明

B1 已落地前端工程底座、PHP manifest loader、页面级开关与公共壳最小注入，因此**首次具备可真实执行的回滚动作**。本手册 v2 记录的是 **2026-11-20 在 dev 实例（`127.0.0.1:8080` / `MYOJ-DEV`）由 AI 代理执行的自验演练**，用于 G1 门禁材料。**G1 已于 2026-11-21 由项目所有者（用户）书面签认通过**，W1（B2/B3/B4）已解除开工禁令，签认依据与附带条件见 [11 · 评审签认记录](11-review-signoff.md) §8；本手册本身是代理自验证据，不构成签认。

三点必须如实说明，不得扩大结论：

1. **B1 只有一版产物**（`home-BvY4pOua.js` 等），因此当时 S4「切回上一稳定版本」只做了**设计验证**（`emptyOutDir: false` 保留旧 hash + 产物缺失时静默降级），没有真实的两版产物切换。**2026-11-21 W1 重建产物后已补做真实切换并通过**（见 §4 S4、§7 第二段演练记录与 [归档](baseline-data/2026-11-21-w1-s4-rollback-drill.txt)），遗留 L8 已闭环。
2. **S5（dev 完整 `install.sh` rsync 演练）按 [AGENTS.md](../../AGENTS.md) 默认冻结**，用户未人为指定更新安装/卸载脚本，本步跳过并登记为遗留项 L4。
3. 演练全程**未修改 `deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`**，未回滚数据库，未清理 `src/web/cache/`、`data/`、上传文件，未重启判题服务。

---

## 2. 回滚原则（不可逾越）

| # | 原则 |
|---|---|
| R1 | 关闭页面级开关即回到旧 PHP 模板，**不依赖重新构建旧前端、不依赖数据库回滚** |
| R2 | 新 API 只新增、不破坏旧响应；必须变更时提升版本并保留适配 |
| R3 | 静态产物按版本**至少保留一个稳定版本**，避免 HTML 回滚后 hash 资源已不存在（B1 由 `emptyOutDir: false` 保证不删除旧 hash 文件） |
| R4 | 提交与状态页回滚前确认草稿、进行中的判题轮询与浏览器缓存行为；**服务端提交记录不因回滚丢失** |
| R5 | 开关只改变呈现，**不改变授权判断**；回滚不得放大或缩小任何权限 |
| R6 | 回滚全程无需 `uninstall.sh` / `deploy.sh` / 数据库迁移；不清理 `src/web/cache/`、`data/`、上传文件 |
| R7 | 任何回滚都要有 `request_id` / 版本号 / 操作人 / 耗时 / 观察结果记录，并写入执行台账 |

---

## 3. B1 实际提供的回滚手段

| 手段 | 实现位置 | 作用 |
|---|---|---|
| 页面级开关 | `src/web/include/frontend_v2.inc.php`（不入库，只提交 `.example`） | 默认全关；**删除该文件即全局回到旧模板**，无需改代码 |
| 命中页缓存隔离 | `frontend_v2_prepare()` | 声明 `Cache-Control: private, no-store, max-age=0`；并 `unset($GLOBALS['cache_file'])`，阻断 `cache_end.php` 把「注入版 HTML」写进 APCu/memcache 共享键 |
| manifest 失败降级 | `frontend_v2_manifest()` / `frontend_v2_entry()` | 缺失、损坏、入口缺失、路径穿越、产物缺失一律返回零输出，只渲染旧模板，绝不空白页（D4） |
| 错误遥测 | `frontend_v2_telemetry()` | 只记 `page` / `version` / `request_id` / `ua` / context，**不记源码、token、密码、cookie、POST body** |
| 产物保留 | `vite.config.ts` 的 `emptyOutDir: false` | 构建不清空 `static/app/`，上一版 hash 资源仍在，支持「只换 manifest 指向」式回退 |

> 关键实现说明：HTTP 的 `no-store` 只约束浏览器与代理，管不到 PHP 自己的共享 HTML 缓存层。若不撤销 `$GLOBALS['cache_file']`，灰度命中页的注入版 HTML 会被写入共享键，未命中用户随后串到新版。B1 在 `header.php`（晚于 `cache_start.php`、早于 `cache_end.php`）撤销它；**不改 `cache_start.php` 缓存键**（P7 顺延 B3 独立安全评审），对未命中页的既有缓存行为零影响。

---

## 4. S1–S7 实演练记录（2026-11-20 · dev 实例）

| 步骤 | 动作 | 通过标准 | 验收证据 | 结果 |
|---|---|---|---|---|
| S1 | 关闭全部开关（删除 `frontend_v2.inc.php`） | 3 页 HTML 与 `pre-b1-html/` 基线归一化后逐字节一致；`php -l` 全通过 | `verify-b1.py` T1：home / problemset / problem 零差异 + 全关未注入灰度缓存头；T6：3 页回到基线 | **PASS** |
| S2 | 人为写坏 manifest（`{ this is not valid json`） | 页面完整渲染旧模板、零注入、无空白页、错误不含敏感信息 | `verify-b1.py` T5（bytes=13117，`<html`…`</html>` 完整、无 `/static/app/`、无挂载点）；PHP 单测 `manifest-missing` / `manifest-corrupt` / `manifest-unsafe` / `asset-missing` 4 场景 | **PASS** |
| S3 | 灰度开启 `home` | 注入 JS+CSS、`private, no-store`、按页面隔离、共享缓存不把新版发给未命中用户 | `verify-b1.py` T4（注入 JS+CSS、Cache-Control=`private, no-store, max-age=0`、题库页不注入、共享键首页未串页）；T6 连续 3 次首页无注入 | **PASS** |
| S4 | 产物回退到上一稳定版本 | 无需数据库回滚、无 hash 资源 404 | **B1 设计验证**：`emptyOutDir: false` 保留旧 hash；PHP 单测 `asset-missing` 验证产物缺失时零注入。**W1 真实演练（2026-11-21）**：`rollback-s4-drill.py` 用 [`2026-11-20-b1-manifest.json`](baseline-data/2026-11-20-b1-manifest.json) 快照把 manifest 切回 B1 版，灰度首页注入旧 hash，2 个旧资源均 200 无 404、首屏仍可读；再切回 W1 版，3 个新资源 200 且非空；关闭开关回到旧首页；finally 恢复 manifest 与开关。**20 PASS / 0 FAIL** | **PASS（设计验证 + 真实切换均通过）** |
| S5 | 在 dev 实例完整走一遍 `install.sh` 同步 | 核对 rsync `--delete` 范围与 `static/app/` 是否到位 | **冻结项**：按 AGENTS.md 只有用户人为指定需要更新安装/卸载脚本后才执行；本次未获指定 | **跳过（遗留 L4）** |
| S6 | 后台代表性页面冒烟（D7） | 公共壳改动未影响后台样式与全局表单 CSRF 行为 | `verify-b1.py` T3：`/admin/`（200/198 B）、`/admin/problem/problem_list.php`（200/479 B），均无注入、无挂载点；PHP 语法 5 文件全 OK | **PASS** |
| S7 | 归档 | 记录每步耗时、操作人、观察结果、回滚是否成功 | 本手册 + `2026-11-20-b1-verification.txt`（26 PASS / 0 FAIL）+ `2026-11-20-b1-php-tests.txt`（10 场景 / 37 断言）+ `2026-11-20-b1-reproducible-build.txt` | **PASS** |

**汇总**：黑盒验收 **26 PASS / 0 FAIL**；PHP 单测 **10 场景 / 37 断言全 PASS**；前端全门禁 7 项全 PASS；PHP 语法 5 文件全 OK。

**归一化口径说明**：首页模板并不以 `</html>` 收尾（结束标签在正文中部，末尾是脚本），`cache_end.php` 的 `<!--not cached-->` 后多带一个换行。验收脚本在剥离全部缓存/计时注释后统一去掉响应末尾连续空白，与 [B0 `measure-baseline.sh`](scripts/measure-baseline.sh) 的「≤3 字节且缓存标记不同 = 确定性差异」口径一致；pre/post 同时归一，不影响零差异判定。

---

## 5. 四类故障处理预案（B1 生效版，附实际命令）

### 5.1 产物缺失（`static/app/` 未同步或目录为空）

1. 现象：开关命中页面无新版样式/交互，控制台出现 hash 资源 404。
2. 立即动作：**关闭开关** → 页面回到旧模板（R1）：
   ```bash
   rm -f src/web/include/frontend_v2.inc.php     # 或把对应 pages.<page> 置 false
   ```
3. 核查：
   ```bash
   ls -la src/web/static/app/ src/web/static/app/assets/
   /usr/bin/python3 docs/w0-baseline/scripts/verify-b1.py     # T1/T2/T6
   ```
4. 恢复：重新交付上一稳定版本产物目录（R3），确认 `manifest.json` 与 HTML 引用版本一致后再开开关。
5. 无需：数据库回滚、重编译旧前端、重启判题服务。
6. 保障：`frontend_v2_head()` 在注入前逐个 `is_file()` 校验产物，缺失即零注入（PHP 单测 `asset-missing` 已验证），不会输出 404 资源。

### 5.2 manifest 损坏 / JSON 解析失败

1. 现象：`manifest.json` 存在但内容损坏、入口缺失、或含 `../` 路径穿越。
2. 系统自动降级（D4）：**不输出任何新脚本/样式**，仅渲染旧模板 + 一条 `error_log` 遥测。
3. 演练命令（临时写坏后自动恢复）：`verify-b1.py` 的 T5；结果：页面 200、`<html>…</html>` 完整、零注入、无空白页。
4. 恢复：
   ```bash
   # 用上一稳定版本的 manifest 覆盖，或重新构建
   cd src/web/frontend && npm ci && npm run build
   ```
5. 错误日志不得含源码/token/密码；`request_id` 取自 `HTTP_X_REQUEST_ID` 或 `REQUEST_TIME_FLOAT`。

### 5.3 开关误开 / 灰度范围错误

1. 立即动作：删除配置文件或把误开的 `pages.<page>` 置回 `false`（全局默认关闭）。
2. 核查共享缓存是否残留新版 HTML：
   ```bash
   /usr/bin/python3 docs/w0-baseline/scripts/verify-b1.py     # T6 连续 3 次首页无注入
   ```
   `frontend_v2_prepare()` 已撤销 `$GLOBALS['cache_file']`，命中页不写共享缓存；必要时只清**该页面**的共享缓存条目，不清整个 `cache/`（R6）。
3. 确认 `groups` / `users` 白名单与 `$OJ_NAME` 前缀（生产 `ZSTUOJ`、dev `MYOJ-DEV`）未串环境（D3/D8）。
4. 记录误开时长、影响用户组、是否有跨用户串缓存，写入台账。

### 5.4 CDN / 缓存未刷新

1. 现象：HTML 已回退但浏览器仍加载旧 hash 资源，或新 HTML 指向已删除的 hash。
2. 动作：命中页已声明 `private, no-store`；静态资源用内容 hash + 长期缓存；必要时刷新 CDN 对应路径或等待 hash 自然失效。
3. **保留上一稳定版本产物目录直至确认零引用**（R3）：`emptyOutDir: false` 保证构建不会删掉旧 hash 文件。
4. 新资源一律根绝对路径 `/static/app/...`，不受 `<base href="/">` 与 CDN 前缀影响（D4）。

---

## 6. G1 门禁三项 · 自验结论

| G1 项 | 证据 | 自验结论 |
|---|---|---|
| 构建可复现 | 独立空目录 `npm ci`（278 包）+ `npm run build`，manifest 与 4 个 hash 产物**逐字节一致**（`2026-11-20-b1-reproducible-build.txt`）；`package-lock.json` 固化精确版本；`.github/workflows/frontend-ci.yml` 在 Ubuntu + Node 22 复现同一命令；前端全门禁 7 项 PASS | **PASS** |
| 开关全关时线上零变化 | `verify-b1.py` T1：3 页与 `pre-b1-html/` 基线归一化后逐字节一致，无 `/static/app/` 注入、无灰度缓存头；T6 回滚后 3 页回到基线；PHP 单测 `default-off` 验证 head/mount 零输出且不动 `cache_file` | **PASS** |
| 回滚手册演练通过 | §4 的 S1/S2/S3/S6/S7 PASS，S4 设计验证 PASS；S5 按 AGENTS.md 冻结跳过（遗留 L4） | **PASS（带 1 项冻结遗留）** |

> **G1 签认人：项目所有者（用户）**。本手册与归档材料是代理自验证据，**不构成签认**；按 [11 · 评审签认记录](11-review-signoff.md) §4 与分批计划 §3，G1 须书面签认后 W1 方可开工。**该签认已于 2026-11-21 完成并通过**（见 11 §8），W1 已解锁；L4/S5 冻结遗留随签认确认接受；**L8 已于 2026-11-21 W1 收尾补做 S4 真实切换并闭环**（20 PASS / 0 FAIL）。

---

## 7. 演练记录（本次实填）

```text
批次：B1          演练日期：2026-11-20 22:0x      执行人：AI 代理    签认人：项目所有者（2026-11-21 补签，见 11 §8）
环境：dev 127.0.0.1:8080 / OJ_NAME=MYOJ-DEV / PHP 8.1.2 / Node 22.22.2
产物版本：manifest home-BvY4pOua.js + home-Cm-hLKZ1.css（B1 唯一一版）
保留的上一稳定版本：无（B1 首版；emptyOutDir:false 已预留保留能力）
开关快照（演练前）：无 frontend_v2.inc.php（默认全关）

S1 [x] T1/T6 3 页零差异与回到基线          结果 PASS
S2 [x] T5 写坏 manifest 零注入且页面完整    结果 PASS
S3 [x] T4 灰度注入 / no-store / 按页隔离    结果 PASS
S4 [x] 设计验证（emptyOutDir:false + 降级）  结果 PASS（真实切换待补）
S5 [ ] 冻结·待指定（AGENTS.md 脚本默认冻结） 结果 跳过，遗留 L4
S6 [x] T3 后台两页冒烟                      结果 PASS
S7 [x] 归档 4 份实测数据 + 本手册            结果 PASS

观察：新版资源 404 数 0   共享缓存串版 0   未处理异常 0
      提交记录是否受影响 否（未触及）  数据库是否回滚 否（应为否）
      黑盒 26 PASS / 0 FAIL   PHP 单测 10 场景 / 37 断言全 PASS
结论：自验通过；G1 于 2026-11-21 由项目所有者书面签认通过，W1 已解锁。
```

**W1 补演练（2026-11-21 · 真实两版产物切换，S4）**

```text
批次：W1（B2/B3/B4）   演练日期：2026-11-21 08:5x   执行人：AI 代理
环境：dev 127.0.0.1:8080 / OJ_NAME=MYOJ-DEV / PHP 8.1.2 / Node 22.22.2
脚本：scripts/rollback-s4-drill.py（finally 恢复 manifest 与开关）
归档：baseline-data/2026-11-21-w1-s4-rollback-drill.txt
B1 快照：baseline-data/2026-11-20-b1-manifest.json（home-BvY4pOua.js / home-Cm-hLKZ1.css）
W1 当前：manifest home-D9KjCSTq.js / home-D8QmpTqu.css（+ problem-D_9oEcRX.css）
前置：两版 hash 资源在 static/app/assets/ 共存（emptyOutDir:false 保留旧版）

S4-0 [x] 两版产物共存、当前 manifest 指向 W1       结果 PASS
S4-1 [x] 切回 B1 manifest：首页 200、注入旧 hash、
         2 个旧资源 200 无 404、首屏内容仍可读、
         全程只读 GET 无需数据库回滚                 结果 PASS
S4-2 [x] 切回 W1 manifest：首页 200、注入新 hash、
         3 个新资源 200 且非空                      结果 PASS
S4-3 [x] 关闭开关回到旧首页、无注入                 结果 PASS
      [x] finally 恢复 W1 manifest 与开关配置       结果 PASS

观察：hash 资源 404 数 0   共享缓存串版 0   未处理异常 0
      数据库是否回滚 否（应为否）  提交记录是否受影响 否（未触及）
      汇总 20 PASS / 0 FAIL
结论：L8「真实两版产物切换回滚」闭环；R1/R3/R6 全部满足。
```

---

## 8. 遗留项与后续建议

| # | 遗留项 | 归属 | 说明 |
|---|---|---|---|
| L4 | S5 dev 完整 `install.sh` rsync 演练、D2 显式 `--include` 规则 | 待用户人为指定 | 按 AGENTS.md 安装/卸载脚本默认冻结，未获指定不实施 |
| L7 | 灰度命中页可能先读到旧共享缓存（`cache_start.php` 早于 `header.php`） | B3 | 属时序降级，页面完整、无注入，验收判为「完整旧模板」；P7 整改时一并评估 |
| L8 | 真实「两版产物切换」回滚 | ~~B2/B3 待补~~ **已闭环（2026-11-21）** | W1 重建产物后两版 hash 共存，`rollback-s4-drill.py` 真实演练 20 PASS / 0 FAIL；见 §4 S4、§7 第二段、[归档](baseline-data/2026-11-21-w1-s4-rollback-drill.txt) |
| L1/L2/L3 | V4（dev 301 兼容层）、V5（dev 造数）、P7（XFF 缓存键） | B3 前置 | 见 [11-review-signoff.md](11-review-signoff.md) §5 条件 A/B/C，不阻塞 B1 |
| — | Web Vitals（LCP/INP/CLS）未采集 | B3/G2 | 需真实数据规模与浏览器环境 |

---

## 9. 回滚验证清单（每批次 DoD 通用项）

- [ ] 关闭开关后立即回到旧模板，且无残留新版资源 404。
- [ ] 数据库、判题记录、提交记录、草稿不受影响。
- [ ] 页面级缓存与 `/api/v1` 缓存隔离生效，无跨用户串缓存。
- [ ] 后台代表性页面视觉与功能回归通过（D7）。
- [ ] 会话保活 iframe 与 `#csrf` 注入在 B10 之前始终存在（D6）。
- [ ] 错误日志含 `request_id`，不含源码/token/密码。
- [ ] 台账记录指标对比与回滚演练结果。
