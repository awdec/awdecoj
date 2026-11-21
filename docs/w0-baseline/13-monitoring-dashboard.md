# 13 · 监控看板 v1 规格与告警规则（G2 验收口径）

- 日期：2026-11-21
- 归属：B3 交付物「监控看板 v1」；G2 门禁「监控与告警可用」的唯一验收依据
- 状态：**本轮补齐并落地**（此前全库仅有交付物清单中的一个名词，无指标项 / 阈值 / 通道定义）

---

## 1. 背景：这是一次规格缺口补齐

[分批落地计划 §3](../frontend-modernization-batches.md) 定义 `G2 门禁（B3 → W2）：首页灰度指标达标、无 P0 缺陷、监控与告警可用`，且 §3 门禁规则明确「G2、G4 为指标门禁，**数据达标即可放行**」。

但 W0 资产与主方案中：

- 「监控看板 v1」只在 [分批落地计划 §5 B3](../frontend-modernization-batches.md) 交付物清单出现 1 次，无任何展开；
- 主方案 §12.2 只给出方向性观测项（API 延迟、失败率、429/500、轮询量、终态延迟；灰度期比较 LCP/INP/CLS、错误率、回退率），**没有指标口径、没有告警阈值、没有告警通道**；
- 代码侧只有 [frontend_v2.php](../../src/web/include/frontend_v2.php) 的 PHP manifest 失败日志，**没有任何 JS 端错误 / Web Vitals 采集**。

即「监控与告警可用」此前**不可验收**——不是数据不够，而是没有定义。本文件先定型规格，再由 `src/web/frontend/src/app/telemetry.ts`、`src/web/api/v1/telemetry.php`、`scripts/monitor-dashboard.py` 落地实现，三者与本文件保持一致。

## 2. 数据链路

```text
浏览器（灰度页 v2 入口）
  ├─ window error / unhandledrejection / 资源失败
  ├─ web-vitals: onLCP / onINP / onCLS
  └─ 挂载异常（createApp 失败）
        │  sendBeacon → 失败降级 fetch(keepalive)
        ▼
POST /api/v1/telemetry.php          （D5：不引入 cache_start.php；private, no-store）
        │  白名单事件、字段脱敏、体积上限、request_id 贯通
        ▼
src/web/var/telemetry/YYYY-MM-DD.jsonl     （JSONL，按天分片，仓库不提交）
        │
        ▼
scripts/monitor-dashboard.py       （聚合 → 阈值判定 → 告警 → 静态看板）
        ├─ docs/w0-baseline/dashboard/index.html
        ├─ docs/w0-baseline/dashboard/alerts.json
        └─ 可选 OJ_ALERT_WEBHOOK（默认关闭）
```

**部署边界**：`src/web/var/telemetry/` 需 Web 进程可写；dev 实例已实测可写（PHP-FPM 与 CLI 同用户）。生产部署需运维创建目录并赋权——安装/卸载脚本按 `AGENTS.md` 默认冻结，本轮**不修改**，仅登记为部署清单项。

## 3. 事件模型与隐私约束

| 事件名 | 触发点 | 关键字段 |
|---|---|---|
| `page_view` | v2 入口装载 | `page`, `version`, `request_id` |
| `web_vital` | web-vitals 回调 | `name`(LCP/INP/CLS), `value`, `rating`, `id` |
| `js_error` | `window.error`（非资源） | `message`(脱敏、≤200 字符), `source` |
| `resource_error` | `window.error` 捕获阶段（资源） | `resource`(URL 路径，去 query) |
| `unhandled_rejection` | `unhandledrejection` | `message`(脱敏) |
| `mount_error` | Vue `createApp().mount()` 抛错 | `message`(脱敏) |
| `api_result` | 可选：调用方主动上报 | `path`, `status`, `duration_ms` |
| `rollback` | 灰度回退演练 / 真实回退 | `from_version`, `reason` |

公共字段：`ts`(UTC ISO8601)、`page`、`version`、`request_id`、`ua`(≤120 字符)、`ip_hash`(REMOTE_ADDR 的 sha256 前 16 位，不存明文)。

**隐私硬约束**（主方案 §12.2 / §10.1）：

- 不记录源码、stack、token、密码、cookie、Authorization、POST body、表单内容；
- URL 只保留 path，剥离 query 与 fragment；
- 客户端 IP 只取 `REMOTE_ADDR`，**不采信 `X-Forwarded-For`**（与 P7 独立安全评审结论一致）；
- 上报失败静默失败，绝不影响旧模板渲染或产生未处理异常。

`request_id` 由前端 `crypto.randomUUID()` 生成，随 payload 上报；服务端回写 `X-Request-Id` 响应头，实现 PHP 日志与前端事件的链路对齐。

## 4. 冻结指标与阈值

性能阈值沿用 [03 §8](03-baseline-measurement.md) / [09 §4](09-decision-record.md) / 主方案 §10.2，不另造口径。

| 编号 | 指标 | 口径 | 冻结阈值 | 来源 |
|---|---|---|---|---|
| M1 | LCP | Slow 4G、CPU 4×、≥5 次有效运行取 p75 | ≤ 2500 ms | QUA-06 |
| M2 | INP | 同上 | ≤ 200 ms | QUA-06 |
| M3 | CLS | 同上 | ≤ 0.1 | QUA-06 |
| M4 | 初始 JS gzip | `check-bundle` 产物检查 | ≤ 170 KiB | 09 §4 |
| M5 | 混合期新增资源 | 产物 raw 合计 | ≤ 98 KiB | 09 §4 |
| M6 | 核心路径未处理异常 | E2E 控制台 | 0 | 09 §4 / B3 验收 |
| M7 | 资源 404 | E2E 网络录制 | 0 | 09 §4 |
| M8 | 挂载错误 | `mount_error` 事件 | 0 | B3 验收 |
| M9 | JS 错误率 | `js_error` / `page_view` | ≤ 1% | 主方案 §12.2 |
| M10 | API 失败率 | `status >= 500` / `api_result` 总数 | ≤ 1% | 主方案 §12.2 |
| M11 | 429 次数 | 窗口内计数 | 0（出现即调查） | 主方案 §12.2 |
| M12 | 回退率 | `rollback` / `page_view` | ≤ 2% | 主方案 §12.2 |
| M13 | 轮询量 / 终态延迟 | B10 状态链路 | **N/A（B10 后启用）** | 主方案 §12.2 |

**P0 缺陷判定**：M6 / M7 / M8 任一 > 0，或 axe serious/critical > 0，或权限矩阵越权即视为存在 P0 缺陷，G2 不得放行。

## 5. 告警规则

| 规则 ID | 条件 | 级别 | 动作 |
|---|---|---|---|
| `A-LCP` | M1 超阈值 | critical | 看板红标 + `--fail-on-alert` 退出码 1 |
| `A-INP` | M2 超阈值 | critical | 同上 |
| `A-CLS` | M3 超阈值 | critical | 同上 |
| `A-JSERR` | M6 > 0 或 M9 > 1% | critical | 同上 |
| `A-404` | M7 > 0 | critical | 同上 |
| `A-MOUNT` | M8 > 0 | critical | 同上 |
| `A-API5XX` | M10 > 1% | critical | 同上 |
| `A-429` | M11 > 0 | warning | 看板黄标 |
| `A-ROLLBACK` | M12 > 2% | warning | 看板黄标 |
| `A-NO-DATA` | 窗口内无 `page_view` | warning | 提示「无流量，指标不可判定」，不视为达标 |

规则由 `monitor-dashboard.py` 的 `RULES` 常量单一事实源实现，阈值集中在本文件 §4；修改任一处须同步另一处。

## 6. 告警通道

| 通道 | 默认 | 说明 |
|---|---|---|
| 告警文件 `dashboard/alerts.json` | **开启** | 落盘，可复测、可归档 |
| 控制台摘要 / 看板红黄标 | **开启** | 无外部依赖 |
| 退出码（`--fail-on-alert`） | **开启** | 供 CI / 值守脚本调用 |
| HTTP webhook（`OJ_ALERT_WEBHOOK`） | 关闭 | 需显式设置环境变量后才外发；不内置邮件/短信/IM（无凭据，避免静默外发） |

> 选择本地通道的原因：当前环境无外部通知服务凭据，且主方案只要求「监控与告警可用」，未指定外部通道。规则引擎与通道解耦，运维接入 webhook 无需改代码。

## 7. 看板 v1

`docs/w0-baseline/dashboard/index.html`：静态单文件、无 CDN、无外部字体、不入库。包含：

1. 指标卡（M1–M13，含样本数 / p75 / 阈值 / 达标状态 / 口径标注）；
2. 告警规则表（触发状态、级别、最近触发时间）；
3. 最近 50 条事件（时间、事件、页面、request_id，不含任何敏感字段）；
4. 环境标注：dev / 数据规模 / 生成时间 / 生产复核提示。

刷新方式：`python3 docs/w0-baseline/scripts/monitor-dashboard.py`（一次性生成）。生产环境可由 cron 定时执行；本轮不新增 cron / systemd（部署类改动，需运维确认）。

## 8. 口径与局限（必须随报告一并引用）

1. **dev 预演 vs 正式 p75**：dev 实例为 `127.0.0.1:8080`、库 `myoj_dev`、**当前无题目/提交数据**（V5 造数受阻）。按 [03 §3](03-baseline-measurement.md) 冻结的数据规模口径与 §8「生产复核项」，本轮 Web Vitals 实测为 **dev 环境、空库、单机 Chromium 的预演值**，用于验证采集链路与阈值判定可用，**不得直接当作线上 p75 结论**。
2. **回退率 / 真实灰度指标**需要真实用户流量的灰度窗口，dev 单浏览器无法产生；本轮只实现采集口径与看板字段，数值标记 `N/A（需灰度窗口）`。
3. **M13（轮询量/终态延迟）** 属 B10，当前 N/A。
4. **47 条旧根路径 301 的 HTTP 实测**依赖 V4（nginx 配置目录不可写），规则清单解析已通过，HTTP 层仍待 root 运维，见 [12 §4.1](12-w1-precondition-review.md)。
5. 生产部署前需：创建可写遥测目录、按 §4 阈值确认告警通道、完成 V5 造数后重采 M1–M3 与 M9/M12。

## 9. 复测命令

```bash
# 1) 采集链路（灰度开启后访问首页即产生事件）
curl -sS -X POST http://127.0.0.1:8080/api/v1/telemetry.php \
  -H 'Content-Type: application/json' \
  -d '{"events":[{"ts":"2026-11-21T01:00:00Z","event":"page_view","page":"home","version":"b1","request_id":"probe"}]}'

# 2) 生成看板 + 判定告警
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py --fail-on-alert

# 3) 告警演练（注入超阈值样本，验证规则引擎真的会触发）
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest

# 4) Web Vitals 真测（Slow 4G、CPU 4×、≥5 次取 p75）
cd src/web/frontend && node scripts/measure-web-vitals.mjs
```

## 10. 与既有文档的关系

- 本文件**不修改** 03/09 已冻结的性能预算与数据规模口径，只补齐「监控看板 v1」缺失的指标项 / 阈值 / 通道定义；
- 门禁必过用例映射见 [04 §门禁表](04-regression-suite.md)：G2 = QUA-02/03/04/06、AUTH-01/04/05、URL-02/03/06、SEC-01；
- G2 实测数据与判定见 [14 · G2 指标实测与判定](14-g2-metrics.md)。
