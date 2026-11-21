# 14 · G2 指标实测与门禁判定（B3 → W2）

> 日期：2026-11-21　环境：dev `127.0.0.1:8080` / `myoj_dev` / **空库** / 单机系统 Chromium
> **当前状态（第三轮 · 2026-11-21 12:14）**：G2 已按分支 2 **有条件放行**、W2 解锁；分支 1 绝对 LCP 仍 FAIL，生产全量灰度未放行（§2.2）
> 上游：[分批落地计划 §2 G2 定义](../frontend-modernization-batches.md) · [03 基线测量 §8 验收口径](03-baseline-measurement.md) · [13 监控看板 v1](13-monitoring-dashboard.md) · [11 §9 分支 2 签认](11-review-signoff.md)
> 证据：`baseline-data/2026-11-21-w1-web-vitals.{txt,json}`、`…-lcp-diagnosis.json`、`…-monitoring-dashboard.txt`、`…-alert-selftest.txt`、`…-g2-branch2-signoff.json`、`…-g2-relative.txt`、`dashboard/{index.html,alerts.json}`

---

## 1. 结论摘要（先看这个）

**G2 门禁（B3 → W2）已按分支 2 有条件放行；W2（B5/B6）解锁，可开工。生产全量灰度仍未放行。**

- **签认**：2026-11-21 **12:14** 项目所有者（与 G1 同一签认人）以「采用分支 2」指令书面批准 [16 §6](16-l11-remediation.md) 第 2 项、不选第 3 项 ⇒ B3 验收标准分支 2「与**经批准**的服务端基线偏差有整改项」两半齐备。记录见 [11 §9](11-review-signoff.md)、[16 §6.1](16-l11-remediation.md) 与机器可读 [`2026-11-21-g2-branch2-signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)。
- **这是有条件放行，不是「性能达标」**：绝对 LCP 实测 **7592 ms > 2500 ms，分支 1 仍记 FAIL**，03 §8 阈值一字未改；`A-LCP` 继续真实触发、看板继续如实显示超标；绝对 LCP 复核顺延至 **B11 退场 Semantic UI 后**（[16 §5](16-l11-remediation.md) 触发条件 1）。
- **生产全量灰度未放行**：V5 造数、生产只读观测、真实灰度窗口（M9/M10/M12）、V4 / P7 仍为**生产放量与 W5 终验的独立前置**，不免除、不伪造、不视为已测；它们不构成 W2 代码开发批次的开工门禁（该门禁由本次签认解除）。

**判定演进（三轮，历史结论均保留）**：

| 轮次 | 时间 | 结论 | 关键动作 |
|---|---|---|---|
| 第一轮 | 2026-11-21 09:00–11:11 | **未放行** | L10 补齐；遥测 / 看板 / 告警 / Web Vitals 真测从无到有；按 03 §8 绝对阈值判 FAIL，登记 L11 |
| 第二轮 | 2026-11-21 12:07 | **未放行** | 补正 §2.1 判定口径（§5 B3 的 OR 分支 + 主方案 §12.2 相对判定）；交付 [16 整改项待签认稿]、L11 探针实测、判定脚本与 CI 护栏 |
| **第三轮** | **2026-11-21 12:14** | **放行（分支 2，有条件）** | 项目所有者书面签认采用分支 2 ⇒ 分支 2 判定达成 ⇒ G2 放行、W2 解锁；生产放量未放行、分支 1 仍 FAIL |

| G2 三项判据 | 第三轮结论 | 依据 |
|---|---|---|
| 首页灰度指标达标 | **PASS（分支 2 口径）** | 经批准的 [16 整改项](16-l11-remediation.md) + 相对旧版逐次 **5/5 不劣化**（§4.1）+ 新增资源预算达标（§4.3）；绝对 LCP 顺延 B11 复核 |
| 无 P0 缺陷 | **PASS（dev 预演口径）** | 10/10 次运行 consoleErr=0、pageErr=0、资源 404/5xx=0、mount_error=0；黑盒 56 PASS、S4 20 PASS |
| 监控与告警可用 | **PASS** | 遥测链路落盘 19 事件 → 看板 v1 → `A-LCP` 真实触发 critical；`--selftest` 3/3 PASS |

> **不得**把本次放行解读为「绝对 LCP 已达标」「生产性能验收通过」或「生产可全量放量」。03 §8「若 PHP 首屏或数据库本身超预算，记为服务端基线问题**单独治理**，不得通过延迟前端指标定义掩盖」继续有效 —— L11 已如实登记、定量归因、归档了治理后仍不达标的负面实测，并有独立于代理的书面批准，属走**已冻结的 OR 分支 2**，不是掩盖或新造口径。

---

## 2. G2 原文与验收拆解

分批计划 §2 原文：

> G2 门禁（B3 → W2）：**首页灰度指标达标、无 P0 缺陷、监控与告警可用**
> 门禁规则：G1、G3 为硬门禁，必须书面签认；**G2、G4 为指标门禁，数据达标即可放行**。任何门禁未通过时，后续批次不得开工。

03 §8 冻结的验收口径：

| 指标 | 目标 | 采集条件 |
|---|---|---|
| LCP | ≤ 2.5 s（p75） | Slow 4G、5 次取 p75 |
| INP | ≤ 200 ms（p75） | 同上 |
| CLS | ≤ 0.1（p75） | 同上 |
| 新增现代入口初始 JS | 单页 gzip ≤ 170 KiB | `check-bundle` |
| 混合期总资源 | 相对基线不得无评审超过 +10% | 基线 983 KiB ⇒ 新增资源上限 98 KiB |
| 控制台 | 核心路径零未处理异常、零资源 404、零挂载错误 | E2E |

13 §4 另冻结 M1–M13 与 A-* 告警阈值，作为「监控与告警可用」的验收定义（此前全库只有交付物名词，无指标项 / 阈值 / 通道定义，这是 G2 一直无法验收的根因之一）。

### 2.1 判定口径补正（2026-11-21 第二轮）

上一版判定仅引用 03 §8 的绝对阈值表，把「LCP 超预算」直接等同 G2 全项 FAIL。复核冻结文档后确认，**另有两条同属已冻结口径的原文被遗漏**。以下为口径补正，**不修改任何冻结条文、不自行放宽阈值、不改判 G2 为通过**：

| 来源 | 原文要点 | 对判定的影响 |
|---|---|---|
| 分批计划 §5 B3 **验收标准** | 「主方案 §10.2 预算达标（LCP ≤ 2.5s / INP ≤ 200ms / CLS ≤ 0.1），**或与经批准的服务端基线偏差有整改项**」 | 预算达标是 **OR 双分支**。分支 2 的成立条件是「**经批准**」+「**整改项**」两件事同时具备；缺一不可，且批准权不在代理 |
| 主方案 §12.2 观测 | 「灰度期间**比较新旧版本**的 LCP/INP/CLS、提交成功率、错误率和回退率」 | 「首页灰度指标」的原始口径包含**新旧版本相对比较**，与绝对阈值互补，而非被其取代 |
| 主方案 §10.2 末句 / 03 §8 末句 | 「若 PHP 首屏或数据库本身超出预算，应记录为服务端基线问题并单独治理，**不能通过延迟前端指标定义掩盖**」 | 禁止的是「掩盖 / 推迟指标定义」。**如实登记独立治理项**恰是该条要求；把偏差藏起来才是违规。二者不矛盾 |

补正后的判定矩阵：

| G2 判据 | 分支 1 · 绝对/直接达标 | 分支 2 · 合规替代路径 | 当前状态 |
|---|---|---|---|
| 首页灰度指标达标 | LCP p75 **7592 ms > 2500 ms** → **FAIL**（如实保留）；INP 16 ms、CLS 0.036 达标 | 相对旧版逐次 **5/5 不劣化**（§4.1）；服务端基线偏差整改项见 [16](16-l11-remediation.md)，**已于 12:14 经批准** | **PASS（分支 2 口径）** |
| 无 P0 缺陷 | dev 预演：0 未处理异常 / 0 资源 404 / 0 挂载错误 → **PASS** | — | PASS（dev 口径） |
| 监控与告警可用 | 真实 `A-LCP` critical 触发 + `--selftest` 3/3 → **PASS** | — | PASS |

**补正后（第二轮）结论仍未放行**，两个前置中第 1 项已于第三轮完成，第 2 项按签认重新定位：

1. ~~签认人对 B3 分支 2 的「服务端基线偏差整改项」作书面批准~~ → **已于 2026-11-21 12:14 完成**（§2.2）；
2. 生产灰度窗口补齐 M9 / M10 / M12 与生产 p75（03 §7 M7、§8 生产复核项）→ 保留为**生产全量放量与 W5 终验**的独立前置，**不构成 W2 开工门禁**；不伪造、不视为已测。

代理不得代签、不得用 dev 预演值冒充生产 p75。

### 2.2 第三轮：分支 2 书面签认与生效范围（2026-11-21 12:14）

- **指令**：「采用分支 2」；**签认人**：项目所有者（用户），与 G1 同一签认人（2026-11-21 08:08）；代理仅代为记录，不代行批准。
- **裁定**：[16 §6](16-l11-remediation.md) 第 1 / 2 / 4 / 5 项**同意**，第 3 项（维持分支 1、W2–W4 冻结至 B11）**不选**。逐条见 [11 §9](11-review-signoff.md)、[16 §6.1](16-l11-remediation.md)。
- **机器可读记录**：[`2026-11-21-g2-branch2-signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)（`agent_self_approval=false`、`signatory_same_as_g1=true`），供 [`g2-relative-check.py`](scripts/g2-relative-check.py) 与 CI 护栏读取。

| 闸门 | 签认前（第二轮） | 签认后（第三轮） |
|---|---|---|
| **G2（B3 → W2）** | 未放行 | **放行（分支 2，有条件）** |
| **W2（B5/B6）开工** | 冻结 | **解锁，可开工** |
| 生产全量灰度放量 | 未放行 | **未放行（不变）** |
| 绝对 LCP 复核 | 阻塞 G2 | **顺延至 B11 退场后**（[16 §5](16-l11-remediation.md) 触发条件 1） |
| V5 / 生产观测 / 真实灰度窗口 / V4 / P7 | G2 独立前置（表述含混） | **生产放量与 W5 终验的独立前置**，保留、不免除、不伪造 |

**明确不因本次签认而改变**：① 绝对 LCP 7592 ms > 2500 ms，**分支 1 仍记 FAIL**，03 §8 阈值一字未改，8.4 s 未写成达标；② `A-LCP` 继续真实触发、看板继续如实显示超标、不静默不调参；③ L11 治理 P0–P2 全部零落盘，公共壳 / 第三方资源未改动，D6/D7 不触发；④ 本次签认不覆盖 G3 / G4，后续门禁仍按各自规则；⑤ 不把「相对不劣化」或「分支 2 放行」扩大解释为「性能已达标」，W2–W4 每批次仍须持续监控 M1–M3。

---

## 3. 本轮交付（可代码闭环部分）

### 3.1 遥测与看板链路

```
web-vitals + window.error + unhandledrejection + mount_error
        ↓  src/web/frontend/src/app/telemetry.ts（脱敏 / 批上报）
sendBeacon 或 fetch(keepalive) → POST /api/v1/telemetry.php
        ↓  事件/字段白名单、request_id、ip_hash、按天 JSONL
src/web/var/telemetry/YYYY-MM-DD.jsonl
        ↓  docs/w0-baseline/scripts/monitor-dashboard.py
docs/w0-baseline/dashboard/index.html + alerts.json
```

- `telemetry.php`：`private, no-store`、405/403/400/503/200 语义、不引入 `cache_start.php`、不记录源码/stack/token/密码/cookie/Authorization/POST body、URL 只保留 path；`php -l` 通过。
- dev 权限：PHP-FPM 为 `www-data`、CLI 为 `awdec`，用 `setfacl` 对 `src/web/var/telemetry/` 精确授权，**未改安装/卸载脚本**（AGENTS.md 冻结）。
- `monitor-dashboard.py`：M1–M13 聚合、`evaluate_rules()` 10 条规则、`--fail-on-alert`、可选 `OJ_ALERT_WEBHOOK`（默认不外发）、静态看板与告警文件。

### 3.2 采集与归因工具

| 脚本 | 作用 |
|---|---|
| `scripts/measure-web-vitals.mjs` | Slow 4G + CPU 4×，legacy / gray 各 5 次，p75，`variantMatch` 断言 |
| `scripts/diagnose-lcp.mjs` | LCP 候选元素、navigation 时序、按 responseEnd 排序的最慢资源、外部域名 |
| `scripts/a11y-components.mjs` | 组件级 axe（L10） |
| `scripts/visual-baseline.mjs` | 37 张视觉基线（L10） |

### 3.3 L10 补齐（与 G2 同轮）

22 组件 + `COMPONENT_MANIFEST` + `COMPONENTS.md`；Storybook 8.6.19（23 story / 7 docs）；组件测试 13 项（前端单测合计 69 PASS）；axe 23/23 PASS（serious/critical/minor/moderate 全 0，含 `incompleteRules` 明细）；视觉基线 37 张 + `--check` 差异 0 / 横向溢出 0；依赖评审见 [15](15-b2-dependency-review.md)。

---

## 4. 实测数据

### 4.1 Web Vitals（10/10 次运行均 MATCH 目标版本）

| 版本 | LCP p75 | INP p75 | CLS p75 | consoleErr | pageErr | 4xx/5xx | 版本断言 |
|---|---:|---:|---:|---:|---:|---:|---|
| legacy（开关全关） | 8424 ms | 152 ms | 0.0362 | 0 | 0 | 0 | 5/5 MATCH |
| gray（`frontend_v2.home`） | **7592 ms** | **16 ms** | **0.036** | 0 | 0 | 0 | 5/5 MATCH |
| 差值（gray − legacy） | **−832 ms** | **−136 ms** | **−0.0002** | — | — | — | — |

- 判定：INP / CLS **达标**；**LCP 绝对预算不达标（FAIL）**，且 legacy 同样不达标。
- 报告：`baseline-data/2026-11-21-w1-web-vitals.txt` / `.json`（`gatePass=false`、`configRestored=true`）。

**相对判定逐次明细**（主方案 §12.2「比较新旧版本」的可自动核查部分；数据取自 `…-web-vitals.json → raw`）：

| 运行 | legacy LCP / INP / CLS | gray LCP / INP / CLS | LCP 不劣化 | 版本断言 |
|---:|---|---|---|---|
| 1 | 8400 / 176 / 0.0362 | 7620 / 24 / 0.036 | ✓ | MATCH / MATCH |
| 2 | 8424 / 144 / 0.0362 | 7592 / 16 / 0.036 | ✓ | MATCH / MATCH |
| 3 | 8424 / 152 / 0.0362 | 7580 / 16 / 0.036 | ✓ | MATCH / MATCH |
| 4 | 8408 / 152 / 0.0362 | 7588 / 16 / 0.036 | ✓ | MATCH / MATCH |
| 5 | 8372 / 152 / 0.0362 | 7580 / 16 / 0.036 | ✓ | MATCH / MATCH |
| **合计** | p75 8424 / 152 / 0.0362 | p75 **7592** / **16** / **0.036** | **5/5** | **10/10 MATCH** |

相对结论：灰度版在 LCP / INP / CLS 三项上**逐次均不劣于**旧版，LCP p75 改善 832 ms（9.9%）、INP 改善 136 ms（89.5%）、CLS 改善 0.0002；两版 10 次运行合计 consoleErr / pageErr / 4xx·5xx **全 0**。
复测脚本：`scripts/g2-relative-check.py`（输出归档为 `baseline-data/2026-11-21-w1-g2-relative.txt`）。
**注意**：相对不劣化是 §12.2 要求的观测结论，**不构成**分支 1 绝对预算达标，也不替代生产灰度窗口。

### 4.2 LCP 归因（`2026-11-21-w1-lcp-diagnosis.json`）

navigation 时序：TTFB **12 ms**、responseEnd 182 ms、DCL 5764 ms、load **8307 ms** —— **服务端不慢**。

最终 LCP 元素为遗留公共壳的轮播背景：

| 时刻 | LCP 候选 | 说明 |
|---:|---|---|
| 5812 ms | `IMG /image/logo.png` | 53,276 B |
| 5868 ms | `DIV` 页脚文字 | — |
| **8432 ms** | **`DIV.carousel-slide.active`（size 169287）** | 背景图 `/image/slide0.jpg` 310,060 B，responseEnd 8304 ms |

关键路径上最慢的遗留资源：

| 资源 | 体积 | responseEnd | 类型 |
|---|---:|---:|---|
| `/theme/css/semantic.min.css?v=0.1` | **628,645 B** | 5443 ms | 渲染阻塞 link |
| `/theme/js/semantic.min.js` | 276,030 B | 3877 ms | script |
| `/vendor/jquery/jquery-latest.js` | 89,964 B | 2068 ms | script |
| `/image/slide0.jpg` | 310,060 B | 8304 ms | CSS 背景（最终 LCP） |
| 4 个字体文件（`.ttf` / `.woff2`） | 约 199 KiB | 6945–7267 ms | CSS 字体 |
| `/favicon.ico` | 219,751 B | 9513 ms | load 之后 |

18 个资源合计约 1.7 MB；Slow 4G 下行约 200 KiB/s，与 8.3 s 的 load 时刻吻合。**结论：LCP 由遗留公共壳的渲染阻塞 CSS + 轮播大图主导，不是 v2 岛屿引入的回归**；v2 新增资源仅 90,142 B（见 §4.3）。

> 数值口径（2026-11-21 W1 审查轮；14:20 提交前二次补正）：本表 `responseEnd` 一律以归档事实源 [`2026-11-21-w1-lcp-diagnosis.json`](baseline-data/2026-11-21-w1-lcp-diagnosis.json) 为准，旧草稿的 `5444 / 3878 / 8305 ms`、`6932–7253 ms` 属抄写 / 取整偏差，已订正。体积列采用**浏览器资源计时口径**（事实源 `size`：310,060 B）；`309,760 B` 是同一文件在磁盘上的实际大小（`stat -c %s src/web/image/slide0.jpg` 实测），相差 300 B 属 HTTP 响应头开销，**两个数值各自成立、并非抄写错误**；LCP 归因讨论网络加载，故统一取浏览器侧 310,060 B。**订正不改变 L11 归因结论、绝对 LCP FAIL 判定与 12:14 分支 2 签认裁定**。

### 4.3 产物预算（`npm run check:bundle`，最终 `home-Chpi3IpT.js`）

| 指标 | 实测 | 上限 | 判定 |
|---|---:|---:|---|
| 初始 JS | raw 78,774 B / **gzip 30,840 B** | 174,080 B（170 KiB） | PASS |
| 新增资源 raw | **90,142 B** | 100,352 B（98 KiB） | PASS |
| 产物文件 | 5 个全部存在、hash 合规 | — | PASS |

> 口径说明：`check-bundle.mjs`（Node `zlib.gzipSync`）为预算门禁权威值；`monitor-dashboard.py`（Python `zlib` level 6）算得 30,756 B，差 84 B 属两端 zlib 实现差异，raw 值两者一致（90,142 B）。不以看板数值替代门禁。
>
> **raw 口径补充**（2026-11-21 W1 审查轮）：`初始 JS raw 78,774 B` 是 `check-bundle.mjs` 对 **3 个 JS 入口** 的合计（home 78,742 B + problem 1 B + problemset 31 B），与 `verify-w1.py` T7 记录的 home 单文件 **78,742 B** 属不同统计口径，两者均正确；gzip 30,840 B 同为 3 个 JS 的 gzip 合计。
>
> **判定脚本健壮性**（同轮）：[`g2-relative-check.py`](scripts/g2-relative-check.py) 的 [C] 段原要求 `raw_total == 90_142`（W1 归档字节数）才判 PASS。W2 解锁后新增页面产物属正常重建，会触发误报 FAIL 并连带把 G2 判回「未放行」。现改为**按当前产物实时计算**、只保留「文件齐全 + raw ≤ 98 KiB」硬约束，归档字节数降级为漂移提示；CI 的 `npm run check:bundle` 独立保证 gzip 预算。判定结论与防伪造护栏（B 仍 FAIL / F·G 仍 N/A / 生产未放量）一字未改。

### 4.4 监控 / 告警（真实数据，非注入）

- 遥测落盘 **19 事件**（page_view 10），`LCP p75 = 7592 ms (n=9)`，异常 0 / 资源失败 0 / 挂载错误 0。
- 规则判定 10 条，**`A-LCP` critical 真实触发**（`实测 7592.0 ms（n=9）`），其余 9 条未触发 —— 证明「采集 → 聚合 → 阈值 → 告警文件」链路可用。
- `--selftest`：CASE1（正常样本无 critical）/ CASE2（注入 LCP=3600ms + js_error + mount_error → `A-LCP`/`A-JSERR`/`A-MOUNT`）/ CASE3（无流量 → `A-NO-DATA`）**3/3 PASS**。
- 看板与告警文件：`dashboard/index.html`、`dashboard/alerts.json`；`--fail-on-alert` 可用于值守，webhook 默认未配置、不外发。

### 4.5 回归复跑（新产物 hash 下）

| 项目 | 结果 |
|---|---|
| `verify-w1.py` | **56 PASS / 0 FAIL**（含 T7 产物内容有效性） |
| `rollback-s4-drill.py` | **20 PASS / 0 FAIL**（B1/W1 两版真实切换、finally 恢复） |
| 前端全门禁 | format / typecheck / lint / stylelint / format:check / test / build / check:bundle 全绿 |
| Storybook | 23 story / 7 docs 构建成功 |
| `a11y:components` / `visual:check` | 23/23 PASS；37 张差异 0 |
| `npm ci --dry-run` | exit 0（lockfile 已与 `package.json` 同步） |
| `php -l telemetry.php` | 通过 |
| 全库本地链接 | 见工作报告复检结果 |

---

## 5. 门禁判定与「不得掩盖」的独立治理项

按 03 §8 末句，LCP 超预算**不得**通过推迟指标定义或改写口径消化；但按 §2.1 补正的 B3 验收标准分支 2，**如实登记并经批准的服务端基线偏差整改项**是合规达标路径。第二轮把 L11 升级为正式整改项，第三轮（12:14）完成书面签认，见 [16 · L11 服务端基线偏差整改项（已签认）](16-l11-remediation.md)：

| 编号 | 问题 | 归属 | 整改项状态 |
|---|---|---|---|
| **L11** | 遗留 `semantic.min.css` 628,645 B 渲染阻塞 + `slide0.jpg` 310,060 B 轮播图 → 首页 LCP 约 8.4 s（Slow 4G）；两版共享公共壳，非 v2 回归 | 公共壳 / B10–B11 退场期 | [16](16-l11-remediation.md) 定量归因、P0–P3 分级治理、**不落盘公共壳的实测治理幅度**、复测触发条件与回退齐备；**2026-11-21 12:14 已由项目所有者书面批准（分支 2）**，见 [11 §9](11-review-signoff.md) / [16 §6.1](16-l11-remediation.md)；未改动 `theme/css.php` / `header.php` / 第三方资源，D6/D7 不触发 |

**G2 门禁本身：已放行（§2.2）。** 以下为**生产全量放量与 W5 终验**的独立前置，按 [16 §6](16-l11-remediation.md) 末句「不因本整改项而免除」，本次签认亦**未免除**；均不得伪造、不得用 dev 预演值替代，且**不构成 W2 代码开发批次的开工门禁**：

1. **V5 造数**：≥1000 题 / ≥10000 提交 / ≥500 用户 / ≥20 比赛（03 §3），之后重采 p75；当前 dev 空库，运维权限受阻（见 [12 §4](12-w1-precondition-review.md)）。**未完成**。
2. **生产只读观测复核**：真实用户、真实网络、真实 CDN/缓存下的 p75；本机单机 Chromium 不可代表。**未完成**。
3. **真实灰度窗口**：`M12` 回退率、`M9` JS 错误率、`M10` API 失败率需真实流量；本轮回退率 0/10 为演练值，**不视为已测**。**未完成**。
4. ~~**B3 分支 2 签认**~~ → **已完成（2026-11-21 12:14）**，见 §2.2、[11 §9](11-review-signoff.md) 与机器可读 [`2026-11-21-g2-branch2-signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)。原要求「项目所有者书面批准整改项或调整 LCP 验收口径，代理不得代签」已满足。
5. V4（47 条 301 HTTP 实测）、P7（`cache_start.php` XFF 补丁）仍受运维权限硬阻，P7 补丁草案**未应用**。**未完成**。

> **签认权限**：G1 由项目所有者于 2026-11-21 08:08 书面签认（[11 §8](11-review-signoff.md)）；G2 的分支 2 口径变更由**同一签认人**于 12:14 书面确认（[11 §9](11-review-signoff.md)），代理未自批（`agent_self_approval=false`）。G2 为指标门禁，按 §2「数据达标即可放行」；本次依**已冻结的 OR 分支 2** 判定，未新造口径、未修改 03 §8 阈值。G3 / G4 不受本次签认覆盖，仍按各自规则。

---

## 6. 本轮修复的三处验收可信度缺陷

这些缺陷会直接制造假 PASS / 假数据，故一并记录：

1. **沙箱删除守卫**：`verify-w1.py` / `rollback-s4-drill.py` 的 `CONF.unlink()` 在批量删除次数超阈值时使进程被直接终止（无 traceback），并留下「灰度开启」脏配置。改为写入显式全关配置 —— `frontend_v2_config()` 的 defaults 即 `enabled=false / pages=[]`，与文件不存在等价；配置文件本身已在 `.gitignore`。`measure-web-vitals.mjs` 的 `rmSync` 同步改为写回全关配置。
2. **opcache 秒级 mtime**：PHP opcache 以秒级 mtime 判断 `include` 文件是否变更，同一秒内覆写会被判为未变更，导致「灰度开启」却采到旧版页面（初测 `gray #1` 的 8388 ms 即此类污染）。三个脚本统一在写入前跨过 1 秒边界；`measure-web-vitals.mjs` 新增 `variantMatch` 断言并纳入 `pass` 判定，复测 10/10 MATCH。
3. **硬编码 hash 失效**：`rollback-s4-drill.py` 原写死 `home-D9KjCSTq.js`，前端重新构建为 `home-Chpi3IpT.js` 后 S4-0 即 FAIL。改为从 `manifest.json` 的 `src/app/home.ts` 运行时推导 `file` 与 `css`。

---

## 7. 口径与局限（必须随结论引用）

1. 全部 Web Vitals 为 **dev 预演值**：空库、单机系统 Chromium、Slow 4G + CPU 4× 节流；**不代表生产 p75**。
2. INP 用原生 Event Timing 最大 duration 近似，与 `web-vitals` 库口径可能有差异；两端均如实记录，未做换算。
3. 真实用户回退率 / 错误率 **N/A**；`M13`（轮询量 / 终态延迟）属 B10，本轮不判定。
4. `A-LCP` 触发是**告警链路可用的证明**，不是「G2 达标」；相反它如实报告了未达标事实。
5. 安装/卸载脚本按 AGENTS.md 默认冻结，本轮零改动；`setfacl` 仅为 dev 运行时目录授权，不写入任何部署脚本。
6. 全量 `npm audit` 仍有 18 项 dev/CI 工具链告警（需 major 升级，与 09 §3.2 冻结大版本冲突），生产依赖 `npm audit --omit=dev` 为 0，详见 [15](15-b2-dependency-review.md)，不静默升级。

---

## 8. 复测命令

```bash
# 前端门禁 + 组件门禁
cd src/web/frontend
npm ci && npm run typecheck && npm run lint && npm run stylelint
npm run format:check && npm test && npm run build && npm run check:bundle
npm run build:storybook && npm run a11y:components && npm run visual:check

# G2 采集与看板（需 dev 实例在线）
npm run measure:vitals                 # 双版本各 5 次，输出 txt/json
node scripts/diagnose-lcp.mjs          # LCP 归因
cd ../../../..
python3 docs/w0-baseline/scripts/monitor-dashboard.py
python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest
python3 docs/w0-baseline/scripts/monitor-dashboard.py --fail-on-alert   # 值守模式
python3 docs/w0-baseline/scripts/g2-relative-check.py               # G2 判定证据（读取签认记录）
python3 docs/w0-baseline/scripts/g2-relative-check.py --fail-on-gate  # 值守：放行且证据完整才 exit 0

# 黑盒回归（需 dev 在线）
python3 docs/w0-baseline/scripts/verify-w1.py
python3 docs/w0-baseline/scripts/rollback-s4-drill.py
```

> 开关配置由脚本自动写入并在 finally 恢复为**显式全关**；若中途被中断，请确认 `src/web/include/frontend_v2.inc.php` 的 `pages` 为 `[]` 后再复测。

---

## 9. 与既有文档的关系

- [11-review-signoff.md](11-review-signoff.md) §6 / **§9**：L10 由「待评审」改为「已补齐」；G2 由「未放行」经第二轮补正后，于第三轮由项目所有者书面签认**采用分支 2** → **有条件放行、W2 解锁**；§7 签认栏同步登记。
- [12-w1-precondition-review.md](12-w1-precondition-review.md) §5：登记 L10 闭环、G2 收敛至分支 2 签认、V4/V5/P7 仍受阻（转为生产放量前置）。
- [分批落地计划 §8](../frontend-modernization-batches.md)：B2/B3 台账回填本轮证据，**G2 状态由「未达标 / W2 冻结」更新为「分支 2 已签认 → 放行 / W2 解锁」**，并保留三轮历史注记。
- [16-l11-remediation.md](16-l11-remediation.md)：由「待签认稿」转为「已签认 · 分支 2 生效」，新增 §6.1 记录裁定与生效范围。
- [13-monitoring-dashboard.md](13-monitoring-dashboard.md)：本文件是其 M1–M13 / A-* 的实测判定书；`A-LCP` 在放行后仍保持启用、不静默不调参。
