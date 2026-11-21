# 03 · 基线采集报告（含浏览器矩阵、数据规模与验收口径）

> 采集时间：2026-11-20；采集脚本：`scripts/measure-baseline.sh`；原始数据：`baseline-data/2026-11-20-run1.tsv`（2 轮 × 25 项）。
> 采集方式：只读 HTTP GET，不写库、不提交、不触发判题。Web Vitals 等浏览器内指标不在本脚本范围，见 §7 待测项。

---

## 1. 采集环境（D8）

| 维度 | 基线取值 |
|---|---|
| 环境 | `docs/development-instance.md` 第二套 dev 实例（**不使用生产**） |
| 入口 | `http://127.0.0.1:8080/`（实测 HTTP 200，0.0097s） |
| Web 根 | 仓库 `src/web`（直接跑工作区，改 PHP 刷新即生效） |
| 数据库 | `myoj_dev` / 用户 `myoj_dev` |
| 判题 home | `/home/judge-dev`，端口 UDP 1537 |
| `$OJ_NAME` | `MYOJ-DEV`（会话/CSRF/memcache 键前缀） |
| Nginx | 1.18.0 (Ubuntu)；PHP-FPM pool `myoj-dev` |
| 响应头 | `Content-Type: text/html; charset=UTF-8`；`Cache-Control: no-store, no-cache, must-revalidate`；`Set-Cookie: PHPSESSID...; HttpOnly; SameSite=Strict`；`X-XSS-Protection` / `Referrer-Policy: same-origin` |
| 页面缓存 | 命中时正文尾 `<!-- cached -->`，未命中 `<!--not cached-->`（dev 走 APCu/Memcache 分支；`src/web/cache/` 文件数实测 0） |

### 1.1 数据规模现状（**重要限制**）

dev 实例当前**没有题目与提交数据**：

- `/pages/problem/problem.php?id=1000` → 返回「错误信息」页（`<title>错误信息 - MYOJ-DEV</title>`），不是题面；
- `/api/status-ajax.php?solution_id=1` → `10, 0, 0,unknown,0`（查无记录分支）；
- 榜单、用户中心、状态列表均为空数据壳。

因此本批**只能冻结壳层响应体积与静态资源量级**。所有与数据量相关的基线（列表渲染耗时、榜单长任务、状态页窗口、接口响应体积）必须在「建题 + 传数据」后重采。造数要求见 §3。

---

## 2. 实测基线数据

### 2.1 页面 HTML（未压缩响应体积）

| 页面 | HTTP | 体积 | 缓存标记 | 页面级 `$cache_time` |
|---|---:|---:|---|---:|
| `/` 首页 | 200 | 13,152 B（缓存命中）/ 13,155 B（未命中） | cached / not cached | 30 |
| `/pages/problem/problemset.php` | 200 | 14,355 / 14,358 B | cached / not cached | 10 |
| `/pages/problem/problem.php?id=1000` | 200 | 10,075 B（**错误页，非真实题面**） | — | 10 |
| `/pages/problem/problemstatus.php?id=1000` | 200 | 10,075 B | — | 30 |
| `/pages/submission/status.php` | 200 | 15,298 / 15,301 B | cached / not cached | 2 |
| `/pages/submission/submitpage.php?id=1000` | 200 | 10,105 B | — | — |
| `/pages/contest/contest.php` | 200 | 12,178 / 12,181 B | cached / not cached | 1 / 10 |
| `/pages/contest/contestrank.php?cid=1` | 200 | 10,175 B | — | 10（share=true） |
| `/pages/contest/contestrank-oi.php?cid=1` | 200 | 10,168 B | — | 10 |
| `/pages/user/userinfo.php?user=admin` | 200 | 10,056 B | — | `cache_end` 被注释 |
| `/pages/auth/loginpage.php` | 200 | 11,389 / 11,392 B | cached / not cached | 1 |
| `/pages/misc/news.php` | 200 | 10,183 / 10,186 B | cached / not cached | 30（share=true） |

> 「cached / not cached」3 字节差异来自 `<!-- cached -->` 与 `<!--not cached-->` 标记长度，是确定性差异，不是测量抖动。

### 2.2 接口响应（空数据下的量级）

| 端点 | HTTP | 体积 | 实际内容 / 说明 |
|---|---:|---:|---|
| `/api/status-ajax.php?solution_id=1` | 200 | 18 B | `10, 0, 0,unknown,0`（查无记录） |
| `...&t=json` | 200 | 18 B | 同样走查无记录分支 |
| `/api/csrf.php` | 200 | 102 B | hidden input HTML 片段（非 JSON） |
| `/api/session.php` | 200 | 73 B | 保活 iframe 文档 + 300 秒 reload |
| `/api/service.php` | **404** | 15 B | `接口未启用`，固定 404 |
| `/api/problem-ajax.php?pid=1000` | 200 | 12 B | 出题人缺省文案 |

**默认状态协议（6 段 CSV，无 `application/json`）**：`result, memory KB, time ms, judger, pass_rate*100, user_id`；`memory`/`time` 自带单位后缀需前端拆解；`judger` 对非管理员恒为 `none`；AC 时 `pass_rate` 强制 1；NOIP 提交回显关键词；无权回 `$contest_locks[4]`。`?t=json` 直接返回 `solution` 整行（含 `judger`/`ip`，未脱敏）。详见 `02-permission-matrix.md` §9 P1/P2/P3。

### 2.3 静态资源与首屏资源量（未压缩、不含字体/图片/内联脚本）

| 资源 | 体积 |
|---|---:|
| `theme/css/semantic.min.css` | 628,345 B |
| `theme/css/style.css` | 6,329 B |
| `theme/css/tomorrow.css` | 3,282 B |
| `theme/css/FiraMono.css` | 155 B |
| `theme/css/latin.css` | 588 B |
| `theme/css/Exo.css` | 181 B |
| `theme/css/white.css`（默认皮肤） | 2,360 B |
| **全站 CSS 小计** | **641,240 B ≈ 626 KiB**（`semantic.min.css` 占 98%） |
| `vendor/jquery/jquery-latest.js` | 89,664 B |
| `theme/js/semantic.min.js` | 275,730 B |
| **全站 JS 小计** | **365,394 B ≈ 357 KiB** |
| **首屏合计基线** | **1,006,634 B ≈ 983 KiB** |

按页加载的重资源（**不计入全站首屏**）：`tex-chtml.js` 797,631 B（MathJax 3.2.0）、`echarts.min.js` 987,689 B（ECharts 5.1.1）、`markdown-it.min.js` 123,618 B、`Chart.min.js` 159,638 B、`marked.min.js` 47,995 B、`purify.min.js` 22,305 B、`clipboard.min.js` 10,914 B、`auto_refresh.js` 6,866 B。

目录量级：`src/web/theme/` 7.5M；`theme/css/` 4.0M（其中 `themes/` 字体 3.1M）；`theme/js/` 2.7M；`theme/fonts/` 544K。`semantic.min.css` 会按需拉取 3.1M 图标字体中的若干 woff2，采集时须固定为「单目录单命令」统计，避免 `du` 的父/子 inode 去重误差。

### 2.4 轮询基线（现状行为，B4 的改造对象）

| 位置 | 行为 |
|---|---|
| `theme/js/auto_refresh.js` | `interval=800` 起步，`auto_refresh()` 内 `*=2`；`result<4` 时 `*=1.5`；`setTimeout("auto_refresh();",1000)`；**每条未终态记录单独 GET** `/api/status-ajax.php?solution_id=`；另有 `/api/status-ajax.php?q=user_id&solution_id=` 悬停查询 |
| `theme/submission/submitpage.php` | 固定 `setTimeout(...,2000)` 轮询；`print_result` 再 2000ms；`?tr=1` 取错误详情 |
| `api/status-ajax.php` | `$cache_time=2`、`$OJ_CACHE_SHARE=false`、`Cache-Control: no-cache` |
| `pages/submission/status.php` | 仅展示最新 10000 条（`solution_id > MAX(solution_id)-10000`），提示「仅显示最新 10000 条提交」 |

**待测量**：一次真实判题从提交到终态的总请求数、退避曲线、页面隐藏/卸载后的残留请求（B4 契约测试与压测项）。

---

## 3. 数据规模冻结（造数要求，当前未满足）

| 维度 | 目标规模 | 用途 |
|---|---|---|
| 题目 | ≥ 1000（含长题面、MathJax 公式、PDF 题面、内联图片、多组样例） | 题目列表分页、详情渲染、XSS 样本 |
| 提交 | ≥ 10000（覆盖 result 0–17、CE/RE/WA、test_run、比赛提交） | 状态页 10000 窗口、轮询量 |
| 用户 | ≥ 500（含管理员、source_browser、普通、被隐藏用户） | 权限矩阵、榜单 |
| 比赛 | ≥ 20（ACM/OI、公开/私有密码、未开始/进行中/已结束、封榜、NOIP、子网、个人限时、OI 全程封榜） | 榜单与比赛上下文回归 |
| 榜单行数 | ≥ 500 | 大榜单低端设备长任务 |

造数方式参照 `docs/deployment.md:91-97`：后台导入 FPS 题目或「题目-新增」→ 测试数据放 `/home/judge-dev/data/<problem_id>/` → 提交正确程序确认 AC、错误程序确认 WA/CE/RE。`db.sql` 头几行写死 `jol`，导入 dev 需 `sed` 替换（`install.sh:436-439` / `scripts/setup-dev-instance.sh:410-413` 已实现）。

---

## 4. 浏览器 / 设备矩阵（冻结）

主方案 §16.1 只给「最新两个主要版本，无 IE 支持承诺」，本批补充为可执行矩阵：

| 类别 | 冻结取值 |
|---|---|
| 桌面浏览器 | Chrome、Edge、Firefox 各最新 2 个主要版本；Safari 最新 2 个主要版本（macOS） |
| 移动浏览器 | Chrome for Android、Safari on iOS 各最新 2 个主要版本 |
| 桌面视口 | 1920×1080、1366×768 |
| 移动视口 | 360×800、320×568（**320px 为硬下限**） |
| 缩放 | 100% 与 200%；不禁用双指缩放 |
| 主题 / 动效 | 浅色、深色、减少动态效果（`prefers-reduced-motion`） |
| 低端设备模拟 | CPU 4× 降速 + Slow 4G（用于榜单与提交页） |
| 明确不支持 | IE 全系；不承诺旧版 EdgeHTML |

每个批次视觉回归至少覆盖：浅/深 × 桌面/移动 × 长内容 × 减少动态效果（DoD 要求）。

---

## 5. 网络档位（冻结）

以 Lighthouse CI / Chrome DevTools 预设为准，避免自造口径：

| 档位 | 用途 |
|---|---|
| 宽带（无节流，dev 内网） | 功能回归、结构化 diff |
| Slow 4G（Lighthouse 预设） | 主链路耗时、LCP/INP/CLS 主测量档 |
| Fast 3G（Lighthouse 预设） | 慢网降级与骨架/空错态验证 |
| Offline / 接口失败 | 错误态、重试上限、无残留请求 |

**p75 口径**：每个页面每档位至少 5 次有效运行取 p75，不以开发机一次跑分代替（主方案 §10.2）。

---

## 6. 可重复性结论

`bash scripts/measure-baseline.sh --runs 2 --check` 实测：

- 25 项中 **19 项体积偏差 = 0**；
- 6 个页面（首页、题库、状态列表、比赛列表、登录、公告）偏差 = 3 字节，run1 为 `not cached`、run2 为 `cached`，判定为 **OK（缓存标记差异）**；
- 无 WARN，脚本结论：基线在同一环境可重复测量。

**约定阈值**：响应体积偏差须为 0，或 ≤ 3 字节且两轮缓存标记不同；`time_total` 不设硬阈值（dev 环境噪声大）；Web Vitals 的复测偏差阈值约定为 **p75 相对偏差 ≤ 10%**，超出需先排查环境/缓存/数据规模再判定回归。

---

## 7. 待测项（本批未采集，须在 B1/B3 前补齐）

| # | 待测项 | 采集方式 | 责任批次 |
|---|---|---|---|
| M1 | 六类页面 LCP / INP / CLS（p75，慢网 + 浅深 + 桌面移动） | Lighthouse CI + `web-vitals` / Playwright | B3 前 |
| M2 | 真实数据规模下的主链路耗时（列表、详情、榜单、状态页） | 造数后重跑 `measure-baseline.sh` + Performance API | B1 前 |
| M3 | `status-ajax.php` 轮询请求量与退避曲线（一次判题全程） | Playwright 网络录制 + 压测 | B4 |
| M4 | 主要接口响应体积（有数据时，尤其 `?t=json` 整行） | 造数后采集 | B4 前 |
| M5 | 慢网档位下的主链路耗时与骨架/空错态表现 | Lighthouse throttling | B3 |
| M6 | 大榜单（≥500 行）低端设备长任务与横滚 | Performance 面板 | B7 |
| M7 | 生产环境复核（`$OJ_MEMCACHE`/APCu、CDN、真实数据、`$OJ_NAME`） | 生产只读观测 | 上线前 |
| M8 | 301 兼容层运行时验证（dev 未 include） | 补 include 后 `check-redirects.sh` | B3 前 |

**生产复核项**：dev 的 `$OJ_MEMCACHE=false`、`OJ_RUNNING=4`、共用 memcached 但键含 `$OJ_NAME`；生产配置与数据规模不同，所有 Web Vitals 与资源基线最终以生产只读观测复核，不把 dev 数值直接当线上结论。

---

## 8. 性能预算与验收口径（冻结）

沿用主方案 §10.2，本批补充「基线参照值」与「复测口径」：

| 指标 | 验收目标 | 本批补充 |
|---|---|---|
| LCP | ≤ 2.5s（p75） | Slow 4G、5 次取 p75 |
| INP | ≤ 200ms（p75） | 同上 |
| CLS | ≤ 0.1（p75） | 倒计时数字等宽、MathJax 预留空间 |
| 新增现代入口初始 JS | 单页 gzip ≤ 170 KiB | ACE/MathJax/ECharts/WASM 不计入，但**不得首屏隐式加载** |
| 混合期总资源 | 相对基线无评审不得超过 +10% | **基线 = 983 KiB（未压缩）⇒ 上限约 1,081 KiB**；B11 退场期应显著下降 |
| 主交互长任务 | 单个 < 50ms | 常规页面无不必要长任务 |
| 请求行为 | 无重复无限轮询、无隐藏页持续高频请求、无卸载后更新 | 见 §2.4 基线 |
| 控制台 | 核心路径零未处理异常、零资源 404、零挂载错误 | — |

若 PHP 首屏或数据库本身超预算，记为**服务端基线问题单独治理**，不得通过延迟前端指标定义掩盖。

---

## 9. 归档清单

- `baseline-data/2026-11-20-run1.tsv` —— 2 轮 × 25 项原始测量
- `baseline-data/2026-11-20-redirects.txt` —— 47 条 301 运行时校验（结论：环境未加载兼容层）
- `baseline-data/2026-11-20-rollback-precheck.txt` —— 回滚前置条件自检
- `scripts/measure-baseline.sh` / `check-redirects.sh` / `rollback-drill.sh` —— 可复测脚本
