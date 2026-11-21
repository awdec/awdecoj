#!/usr/bin/env python3
"""W1 / G2 · 监控看板 v1：聚合遥测 JSONL → 指标 → 告警规则 → 静态 HTML 看板。

规格与阈值见 docs/w0-baseline/13-monitoring-dashboard.md（本文件与之单一事实源对齐）。
只使用 Python 标准库；不连数据库、不入库、不修改任何运行时代码。

用法：
  python3 scripts/monitor-dashboard.py                     # 生成看板 + 告警文件 + 文本报告
  python3 scripts/monitor-dashboard.py --fail-on-alert     # 有 critical 告警时退出码 1（CI/值守）
  python3 scripts/monitor-dashboard.py --selftest          # 告警规则演练（注入超阈值样本）
  OJ_ALERT_WEBHOOK=https://... python3 scripts/monitor-dashboard.py   # 可选外发（默认关闭）
"""
from __future__ import annotations

import argparse
import html
import json
import math
import os
import urllib.request
import zlib
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
TELEMETRY_DIR = ROOT / "src/web/var/telemetry"
ASSET_DIR = ROOT / "src/web/static/app"
MANIFEST = ASSET_DIR / "manifest.json"
DASHBOARD_DIR = ROOT / "docs/w0-baseline/dashboard"
BASELINE_DIR = ROOT / "docs/w0-baseline/baseline-data"

# 13-monitoring-dashboard.md §4 冻结阈值
LCP_LIMIT_MS = 2500
INP_LIMIT_MS = 200
CLS_LIMIT = 0.1
JS_GZIP_LIMIT = 170 * 1024
TOTAL_RAW_LIMIT = 98 * 1024
ERROR_RATE_LIMIT = 0.01
API_FAIL_RATE_LIMIT = 0.01
ROLLBACK_RATE_LIMIT = 0.02


def gzip_size(data: bytes) -> int:
    """与 Node zlib.gzipSync 默认 level 6 对齐（check-bundle.mjs 口径）。"""
    compressor = zlib.compressobj(6, zlib.DEFLATED, 16 + zlib.MAX_WBITS)
    return len(compressor.compress(data) + compressor.flush())


def bundle_metrics() -> dict | None:
    if not MANIFEST.is_file():
        return None
    try:
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    files: set[str] = set()
    for entry in manifest.values():
        if isinstance(entry, dict) and isinstance(entry.get("file"), str):
            files.add(entry["file"])
            for css in entry.get("css", []):
                if isinstance(css, str):
                    files.add(css)
    js_gzip = 0
    total_raw = 0
    for rel in sorted(files):
        path = ASSET_DIR / rel
        if not path.is_file():
            continue
        raw = path.read_bytes()
        total_raw += len(raw)
        if rel.endswith(".js"):
            js_gzip += gzip_size(raw)
    return {"js_gzip": js_gzip, "total_raw": total_raw, "files": len(files)}


def load_events() -> list[dict]:
    events: list[dict] = []
    if not TELEMETRY_DIR.is_dir():
        return events
    for path in sorted(TELEMETRY_DIR.glob("*.jsonl")):
        try:
            for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    record = json.loads(line)
                except ValueError:
                    continue
                if isinstance(record, dict):
                    events.append(record)
        except OSError:
            continue
    return events


def p75(values: list[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = max(0, math.ceil(0.75 * len(ordered)) - 1)
    return ordered[index]


def compute_metrics(events: list[dict], bundle: dict | None) -> dict:
    counts = Counter(str(e.get("event", "")) for e in events)
    vitals: dict[str, list[float]] = {"LCP": [], "INP": [], "CLS": []}
    api_total = 0
    api_5xx = 0
    api_429 = 0
    for event in events:
        name = str(event.get("event", ""))
        if name == "web_vital":
            metric = str(event.get("name", "")).upper()
            value = event.get("value")
            if metric in vitals and isinstance(value, (int, float)) and not isinstance(value, bool):
                vitals[metric].append(float(value))
        elif name == "api_result":
            api_total += 1
            status = event.get("status")
            if isinstance(status, (int, float)):
                if status >= 500:
                    api_5xx += 1
                if status == 429:
                    api_429 += 1

    page_views = counts.get("page_view", 0)
    js_errors = counts.get("js_error", 0) + counts.get("unhandled_rejection", 0)
    return {
        "lcp": p75(vitals["LCP"]),
        "inp": p75(vitals["INP"]),
        "cls": p75(vitals["CLS"]),
        "lcp_n": len(vitals["LCP"]),
        "inp_n": len(vitals["INP"]),
        "cls_n": len(vitals["CLS"]),
        "page_views": page_views,
        "js_errors": js_errors,
        "resource_errors": counts.get("resource_error", 0),
        "mount_errors": counts.get("mount_error", 0),
        "js_error_rate": (js_errors / page_views) if page_views else None,
        "api_total": api_total,
        "api_5xx": api_5xx,
        "api_fail_rate": (api_5xx / api_total) if api_total else None,
        "api_429": api_429,
        "rollbacks": counts.get("rollback", 0),
        "rollback_rate": (counts.get("rollback", 0) / page_views) if page_views else None,
        "js_gzip": bundle["js_gzip"] if bundle else None,
        "total_raw": bundle["total_raw"] if bundle else None,
        "total_events": len(events),
    }


def evaluate_rules(m: dict) -> list[dict]:
    """13-monitoring-dashboard.md §5 告警规则表。"""
    rules = []

    def add(rule_id: str, level: str, triggered: bool, condition: str, detail: str) -> None:
        rules.append(
            {
                "id": rule_id,
                "level": level,
                "triggered": bool(triggered),
                "condition": condition,
                "detail": detail,
            }
        )

    add(
        "A-LCP",
        "critical",
        m["lcp"] is not None and m["lcp"] > LCP_LIMIT_MS,
        f"LCP p75 > {LCP_LIMIT_MS} ms",
        f"实测 {m['lcp']} ms（n={m['lcp_n']}）" if m["lcp"] is not None else "无样本",
    )
    add(
        "A-INP",
        "critical",
        m["inp"] is not None and m["inp"] > INP_LIMIT_MS,
        f"INP p75 > {INP_LIMIT_MS} ms",
        f"实测 {m['inp']} ms（n={m['inp_n']}）" if m["inp"] is not None else "无样本",
    )
    add(
        "A-CLS",
        "critical",
        m["cls"] is not None and m["cls"] > CLS_LIMIT,
        f"CLS p75 > {CLS_LIMIT}",
        f"实测 {m['cls']}（n={m['cls_n']}）" if m["cls"] is not None else "无样本",
    )
    add(
        "A-JSERR",
        "critical",
        m["js_errors"] > 0 or (m["js_error_rate"] is not None and m["js_error_rate"] > ERROR_RATE_LIMIT),
        "未处理异常 > 0 或 JS 错误率 > 1%",
        f"异常 {m['js_errors']} 条，错误率 {m['js_error_rate']}",
    )
    add("A-404", "critical", m["resource_errors"] > 0, "资源失败 > 0", f"{m['resource_errors']} 条")
    add("A-MOUNT", "critical", m["mount_errors"] > 0, "挂载错误 > 0", f"{m['mount_errors']} 条")
    add(
        "A-API5XX",
        "critical",
        m["api_fail_rate"] is not None and m["api_fail_rate"] > API_FAIL_RATE_LIMIT,
        "API 5xx 率 > 1%",
        f"{m['api_5xx']}/{m['api_total']}",
    )
    add("A-429", "warning", m["api_429"] > 0, "出现 429", f"{m['api_429']} 次")
    add(
        "A-ROLLBACK",
        "warning",
        m["rollback_rate"] is not None and m["rollback_rate"] > ROLLBACK_RATE_LIMIT,
        "回退率 > 2%",
        f"{m['rollbacks']}/{m['page_views']}",
    )
    add(
        "A-NO-DATA",
        "warning",
        m["page_views"] == 0,
        "窗口内无 page_view",
        f"page_view={m['page_views']}；指标不可判定",
    )
    return rules


def metric_cards(m: dict) -> list[tuple[str, str, str, str]]:
    """返回 (编号, 名称, 实测, 判定/阈值) 四元组。"""

    def vital(value, count, limit, unit, name):
        if value is None:
            return ("N/A", f"无样本（需 ≥5 次有效运行）", name)
        status = "PASS" if value <= limit else "FAIL"
        return (status, f"{value:g} {unit} · p75 · n={count}", name)

    cards = []
    for code, key, count_key, limit, unit, label in [
        ("M1", "lcp", "lcp_n", LCP_LIMIT_MS, "ms", "LCP"),
        ("M2", "inp", "inp_n", INP_LIMIT_MS, "ms", "INP"),
        ("M3", "cls", "cls_n", CLS_LIMIT, "", "CLS"),
    ]:
        status, detail, _ = vital(m[key], m[count_key], limit, unit, label)
        cards.append((code, label, detail, f"阈值 ≤ {limit}{unit} · {status}"))
    cards.append(
        (
            "M4",
            "初始 JS gzip",
            f"{m['js_gzip']} B" if m["js_gzip"] is not None else "无产物",
            f"阈值 ≤ {JS_GZIP_LIMIT} B",
        )
    )
    cards.append(
        (
            "M5",
            "混合期新增资源",
            f"{m['total_raw']} B" if m["total_raw"] is not None else "无产物",
            f"阈值 ≤ {TOTAL_RAW_LIMIT} B",
        )
    )
    cards.append(("M6", "未处理异常", str(m["js_errors"]), "阈值 0"))
    cards.append(("M7", "资源失败", str(m["resource_errors"]), "阈值 0"))
    cards.append(("M8", "挂载错误", str(m["mount_errors"]), "阈值 0"))
    cards.append(
        (
            "M9",
            "JS 错误率",
            f"{m['js_error_rate']:.2%}" if m["js_error_rate"] is not None else "N/A",
            "阈值 ≤ 1%",
        )
    )
    cards.append(
        (
            "M10",
            "API 失败率",
            f"{m['api_fail_rate']:.2%}" if m["api_fail_rate"] is not None else "N/A（无 api_result）",
            "阈值 ≤ 1%",
        )
    )
    cards.append(("M11", "429 次数", str(m["api_429"]), "出现即调查"))
    cards.append(
        (
            "M12",
            "回退率",
            f"{m['rollback_rate']:.2%}" if m["rollback_rate"] is not None else "N/A（需灰度窗口）",
            "阈值 ≤ 2%",
        )
    )
    cards.append(("M13", "轮询量 / 终态延迟", "N/A", "B10 后启用"))
    return cards


def render_html(m: dict, rules: list[dict], events: list[dict], generated: str) -> str:
    critical = [r for r in rules if r["triggered"] and r["level"] == "critical"]
    warning = [r for r in rules if r["triggered"] and r["level"] == "warning"]
    cards_html = "\n".join(
        f"""      <div class="card">
        <div class="card-id">{html.escape(code)}</div>
        <div class="card-name">{html.escape(name)}</div>
        <div class="card-value">{html.escape(value)}</div>
        <div class="card-limit">{html.escape(limit)}</div>
      </div>"""
        for code, name, value, limit in metric_cards(m)
    )
    rules_html = "\n".join(
        f"""      <tr class="{'bad' if r['triggered'] and r['level'] == 'critical' else ('warn' if r['triggered'] else '')}">
        <td>{html.escape(r['id'])}</td><td>{html.escape(r['level'])}</td>
        <td>{html.escape(r['condition'])}</td>
        <td>{'触发' if r['triggered'] else '未触发'}</td>
        <td>{html.escape(r['detail'])}</td>
      </tr>"""
        for r in rules
    )
    recent = list(reversed(events))[:50]
    events_html = "\n".join(
        f"""      <tr><td>{html.escape(str(e.get('ts', '')))}</td>
        <td>{html.escape(str(e.get('event', '')))}</td>
        <td>{html.escape(str(e.get('page', '')))}</td>
        <td>{html.escape(str(e.get('request_id', '')))}</td></tr>"""
        for e in recent
    )
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HUSTOJ-lite · 监控看板 v1（G2）</title>
<style>
  :root {{ color-scheme: light; }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; padding: 32px; background: #f8fafc; color: #0f172a;
         font: 15px/1.6 system-ui, -apple-system, "PingFang SC", sans-serif; }}
  .wrap {{ max-width: 1180px; margin: 0 auto; }}
  h1 {{ font-size: 26px; margin: 0 0 6px; }}
  h2 {{ font-size: 18px; margin: 32px 0 12px; }}
  .sub {{ color: #475569; font-size: 13px; margin: 0 0 20px; }}
  .banner {{ padding: 14px 18px; border-radius: 10px; margin-bottom: 20px;
             border: 1px solid #e2e8f0; background: #fff; }}
  .banner.ok {{ border-color: #86efac; background: #f0fdf4; }}
  .banner.bad {{ border-color: #fca5a5; background: #fef2f2; }}
  .banner strong {{ font-size: 16px; }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px; }}
  .card {{ background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; }}
  .card-id {{ font: 12px ui-monospace, monospace; color: #64748b; }}
  .card-name {{ font-weight: 600; margin: 4px 0 8px; }}
  .card-value {{ font: 16px ui-monospace, monospace; }}
  .card-limit {{ font-size: 12px; color: #64748b; margin-top: 6px; }}
  table {{ width: 100%; border-collapse: collapse; background: #fff;
           border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }}
  th, td {{ padding: 9px 12px; text-align: left; border-bottom: 1px solid #e2e8f0; font-size: 13px; }}
  th {{ background: #f1f5f9; font-weight: 600; }}
  tr.bad {{ background: #fef2f2; }}
  tr.warn {{ background: #fffbeb; }}
  .note {{ background: #fff; border: 1px solid #e2e8f0; border-left: 4px solid #6366f1;
           border-radius: 8px; padding: 14px 18px; font-size: 13px; color: #334155; }}
  code {{ font-family: ui-monospace, monospace; }}
</style>
</head>
<body>
<div class="wrap">
  <h1>监控看板 v1 · G2 门禁</h1>
  <p class="sub">生成时间 {html.escape(generated)} · 数据源 <code>src/web/var/telemetry/*.jsonl</code> · 共 {m['total_events']} 条事件 · 规格见 <code>docs/w0-baseline/13-monitoring-dashboard.md</code></p>

  <div class="banner {'bad' if critical else ('ok' if not warning else '')}">
    <strong>{'存在 critical 告警：' + str(len(critical)) + ' 条' if critical else ('无 critical 告警' if not warning else '无 critical 告警，' + str(len(warning)) + ' 条 warning')}</strong>
    <div>critical 触发 {len(critical)} 条 / warning 触发 {len(warning)} 条 / 规则总数 {len(rules)} 条</div>
  </div>

  <h2>指标卡（M1–M13）</h2>
  <div class="grid">
{cards_html}
  </div>

  <h2>告警规则</h2>
  <table>
    <thead><tr><th>规则</th><th>级别</th><th>条件</th><th>状态</th><th>实测</th></tr></thead>
    <tbody>
{rules_html}
    </tbody>
  </table>

  <h2>最近 {len(recent)} 条事件</h2>
  <table>
    <thead><tr><th>时间 (UTC)</th><th>事件</th><th>页面</th><th>request_id</th></tr></thead>
    <tbody>
{events_html}
    </tbody>
  </table>

  <h2>口径与局限</h2>
  <div class="note">
    本实例为 dev（<code>127.0.0.1:8080</code> / 库 <code>myoj_dev</code>），<strong>当前无题目与提交数据</strong>（V5 造数受运维权限限制）。
    Web Vitals 数值为 dev 空库、单机 Chromium 的预演值，用于验证采集链路与告警判定可用；
    按 <code>03-baseline-measurement.md §3/§8</code> 冻结口径，正式线上 p75 结论仍需生产只读观测复核与 V5 造数后重采。
    回退率（M12）需要真实用户灰度窗口；轮询量 / 终态延迟（M13）属 B10。
    本看板不记录源码、token、密码、cookie、POST body 或表单内容。
  </div>
</div>
</body>
</html>
"""


def send_webhook(url: str, payload: dict) -> str:
    try:
        request = urllib.request.Request(
            url,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            return f"HTTP {response.status}"
    except Exception as error:  # noqa: BLE001 - 外发失败不影响本地看板
        return f"FAILED: {error}"


def selftest() -> int:
    """告警演练：注入超阈值样本，验证规则引擎真的会触发；不写 JSONL、不污染看板。"""
    lines = ["W1 / G2 · 监控告警规则演练（selftest）", "日期：2026-11-21", ""]
    normal = [{"event": "page_view", "page": "home"} for _ in range(10)]
    normal += [{"event": "web_vital", "name": "LCP", "value": 1200} for _ in range(5)]
    normal += [{"event": "web_vital", "name": "INP", "value": 80} for _ in range(5)]
    normal += [{"event": "web_vital", "name": "CLS", "value": 0.02} for _ in range(5)]
    baseline = compute_metrics(normal, {"js_gzip": 30000, "total_raw": 80000})
    base_rules = evaluate_rules(baseline)
    base_critical = [r["id"] for r in base_rules if r["triggered"] and r["level"] == "critical"]
    lines.append(f"[CASE 1] 正常样本：critical 触发 = {base_critical or '无'}（预期无）")

    bad = normal + [{"event": "web_vital", "name": "LCP", "value": 3600} for _ in range(6)]
    bad += [{"event": "js_error", "message": "probe"}, {"event": "mount_error", "message": "probe"}]
    bad_metrics = compute_metrics(bad, {"js_gzip": 30000, "total_raw": 80000})
    bad_rules = evaluate_rules(bad_metrics)
    bad_ids = [r["id"] for r in bad_rules if r["triggered"] and r["level"] == "critical"]
    lines.append(
        f"[CASE 2] 注入 LCP=3600ms / js_error / mount_error：critical 触发 = {bad_ids}（预期含 A-LCP、A-JSERR、A-MOUNT）"
    )

    no_data = evaluate_rules(compute_metrics([], None))
    no_data_warn = [r["id"] for r in no_data if r["triggered"] and r["level"] == "warning"]
    lines.append(f"[CASE 3] 无流量：warning 触发 = {no_data_warn}（预期含 A-NO-DATA）")
    lines.append("")

    case1 = base_critical == []
    case2 = all(x in bad_ids for x in ["A-LCP", "A-JSERR", "A-MOUNT"])
    case3 = "A-NO-DATA" in no_data_warn
    passed = case1 and case2 and case3
    lines.append(f"CASE1={'PASS' if case1 else 'FAIL'}  CASE2={'PASS' if case2 else 'FAIL'}  CASE3={'PASS' if case3 else 'FAIL'}")
    lines.append(f"告警规则引擎演练：{'PASS' if passed else 'FAIL'}")

    BASELINE_DIR.mkdir(parents=True, exist_ok=True)
    path = BASELINE_DIR / "2026-11-21-w1-alert-selftest.txt"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\n报告：{path}")
    return 0 if passed else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="G2 监控看板 v1 聚合与告警")
    parser.add_argument("--fail-on-alert", action="store_true", help="有 critical 告警时退出码 1")
    parser.add_argument("--selftest", action="store_true", help="执行告警规则演练")
    args = parser.parse_args()

    if args.selftest:
        return selftest()

    events = load_events()
    bundle = bundle_metrics()
    metrics = compute_metrics(events, bundle)
    rules = evaluate_rules(metrics)
    critical = [r for r in rules if r["triggered"] and r["level"] == "critical"]
    warning = [r for r in rules if r["triggered"] and r["level"] == "warning"]
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    DASHBOARD_DIR.mkdir(parents=True, exist_ok=True)
    BASELINE_DIR.mkdir(parents=True, exist_ok=True)
    html_path = DASHBOARD_DIR / "index.html"
    html_path.write_text(render_html(metrics, rules, events, generated), encoding="utf-8")

    alerts = {
        "generated_at": generated,
        "environment": "dev / myoj_dev / 空库（V5 造数受阻）",
        "critical": critical,
        "warning": warning,
        "metrics": metrics,
        "rules": rules,
    }
    alerts_path = DASHBOARD_DIR / "alerts.json"
    alerts_path.write_text(json.dumps(alerts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    webhook = os.environ.get("OJ_ALERT_WEBHOOK", "")
    webhook_status = "未配置（默认不外发）"
    if webhook and (critical or warning):
        webhook_status = send_webhook(webhook, alerts)

    lines = [
        "W1 / G2 · 监控看板 v1 生成报告",
        f"日期：2026-11-21    生成时间：{generated}",
        f"事件总数：{metrics['total_events']}    page_view：{metrics['page_views']}",
        f"LCP p75={metrics['lcp']} (n={metrics['lcp_n']})  INP p75={metrics['inp']} (n={metrics['inp_n']})  CLS p75={metrics['cls']} (n={metrics['cls_n']})",
        f"未处理异常={metrics['js_errors']}  资源失败={metrics['resource_errors']}  挂载错误={metrics['mount_errors']}",
        f"产物：初始 JS gzip={metrics['js_gzip']} B  新增资源 raw={metrics['total_raw']} B",
        f"critical={len(critical)}  warning={len(warning)}  规则总数={len(rules)}",
        f"Webhook：{webhook_status}",
        "",
    ]
    for rule in rules:
        lines.append(
            f"  [{'触发' if rule['triggered'] else '未触发'}] {rule['id']} ({rule['level']}) {rule['condition']} — {rule['detail']}"
        )
    lines += [
        "",
        f"看板：{html_path}",
        f"告警文件：{alerts_path}",
        "口径：dev 空库预演值，正式 p75 需生产只读观测复核（03 §3/§8）；回退率需灰度窗口；M13 属 B10。",
    ]
    report_path = BASELINE_DIR / "2026-11-21-w1-monitoring-dashboard.txt"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\n文本报告：{report_path}")

    if args.fail_on_alert and critical:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
