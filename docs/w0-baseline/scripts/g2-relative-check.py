#!/usr/bin/env python3
"""G2 门禁判定证据生成器（B3 → W2）。

把 G2「首页灰度指标达标、无 P0 缺陷、监控与告警可用」三判据中
**可由本地证据自动核查**的部分固化为可复测报告，并把不可自动判定、
必须人工签认或依赖生产窗口的部分显式标记为 N/A（不伪造）。

判定依据：
  - 分批计划 §5 B3 验收标准：预算达标「或与经批准的服务端基线偏差有整改项」（OR 双分支）
  - 主方案 §12.2：灰度期间比较新旧版本的 LCP/INP/CLS、错误率、回退率（相对判定）
  - 主方案 §10.2 / 03 §8：LCP ≤ 2.5s、INP ≤ 200ms、CLS ≤ 0.1（绝对预算，p75）
  - 03 §7 M7 / §8 生产复核项：生产只读观测（本环境 N/A）
  - 2026-11-21 12:14 项目所有者书面签认「采用分支 2」（11 §9 / 16 §6.1）

输入（只读）：
  docs/w0-baseline/baseline-data/2026-11-21-w1-web-vitals.json
  docs/w0-baseline/baseline-data/2026-11-21-g2-branch2-signoff.json
  docs/w0-baseline/dashboard/alerts.json
  src/web/static/app/manifest.json + assets/

输出：
  docs/w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt

默认总是 exit 0（本脚本生成证据，不充当 CI 门禁）；
--fail-on-gate 时若 G2 未放行或证据不完整则 exit 1，供值守使用。

**重要 · 防伪造边界**：签认后本脚本按已批准的分支 2 口径判定
「G2 有条件放行 / W2 解锁」，但：
  - [B] 分支 1 绝对预算**仍如实输出 FAIL**，绝不改写为达标或调低阈值；
  - F（真实灰度窗口）/ G（生产 p75）**仍为 N/A**，生产全量灰度判为「未放行」；
  - V5 造数 / 生产观测 / 真实灰度窗口 / V4 / P7 仍列为独立前置；
  - 不代行批准（签认记录 agent_self_approval=false），不生成任何生产数据。

2026-11-21 W1 审查轮修正：[C] 段不再要求当前产物 raw 等于 W1 归档的 90,142 B。
W2 解锁后新增页面产物会合法改变体积，绑死归档字节数会误报 [C] FAIL 并把
G2 判回「未放行」。现按当前产物实时判定（文件齐全 + raw <= 98 KiB），
归档值仅作漂移提示；gzip 预算由 CI 的 npm run check:bundle 独立保证。
所有防伪造断言与签认结论不变。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "docs/w0-baseline/baseline-data"
VITALS_JSON = DATA / "2026-11-21-w1-web-vitals.json"
SIGNOFF_JSON = DATA / "2026-11-21-g2-branch2-signoff.json"
ALERTS_JSON = ROOT / "docs/w0-baseline/dashboard/alerts.json"
MANIFEST = ROOT / "src/web/static/app/manifest.json"
ASSETS = ROOT / "src/web/static/app"
REMEDIATION = ROOT / "docs/w0-baseline/16-l11-remediation.md"
SIGNOFF_DOC = ROOT / "docs/w0-baseline/11-review-signoff.md"
PROBE_JSON = DATA / "2026-11-21-w1-l11-probe.json"
OUT = DATA / "2026-11-21-w1-g2-relative.txt"

LIMITS = {"lcp": 2500.0, "inp": 200.0, "cls": 0.1}
JS_GZIP_LIMIT = 170 * 1024
RAW_TOTAL_LIMIT = 98 * 1024
# W1 归档时的 check-bundle 实测值（Node zlib.gzipSync，预算门禁权威口径）。
# 仅作为漂移提示与历史参考，不参与 [C] 判定：产物重建会合法改变体积。
W1_ARCHIVED_INITIAL_JS_GZIP = 30_840
W1_ARCHIVED_TOTAL_RAW = 90_142


def p75(values: list[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, -(-3 * len(ordered) // 4) - 1)]


def mark(ok: bool) -> str:
    return "PASS" if ok else "FAIL"


def read_signoff() -> tuple[bool, dict]:
    """读取机器可读签认记录。缺失或字段不符一律视为未批准（fail-closed）。"""
    if not SIGNOFF_JSON.is_file():
        return False, {}
    try:
        s = json.loads(SIGNOFF_JSON.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False, {}
    valid = (
        s.get("decision") == "branch-2"
        and s.get("signatory_same_as_g1") is True
        and s.get("agent_self_approval") is False
        and s.get("effect", {}).get("g2_gate") == "RELEASED_WITH_CONDITIONS"
        and s.get("effect", {}).get("w2_batches") == "UNLOCKED"
        and s.get("effect", {}).get("production_full_rollout") == "NOT_RELEASED"
    )
    return valid, s


def main() -> tuple[int, bool]:
    """返回 (退出码, G2 是否已放行)。签认记录由 read_signoff() 校验，不硬编码结论。"""
    lines: list[str] = []
    add = lines.append

    add("G2 门禁判定证据（B3 → W2）· 可自动核查部分")
    add("生成：docs/w0-baseline/scripts/g2-relative-check.py")
    add("环境：dev 127.0.0.1:8080 / myoj_dev / 空库 / 单机 Chromium / Slow 4G + CPU 4×")
    add("")
    add("口径：dev 预演值，不代表生产 p75；生产灰度窗口与生产放量不是可自动判定项。")
    add("")

    if not VITALS_JSON.is_file():
        add(f"[ERROR] 缺少实测数据 {VITALS_JSON}")
        OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return 2, False
    vitals = json.loads(VITALS_JSON.read_text(encoding="utf-8"))
    legacy = vitals["raw"]["legacy"]
    gray = vitals["raw"]["gray"]

    # ---- A. 相对判定（主方案 §12.2） ----
    add("=== A. 相对判定：灰度版 vs 旧版（主方案 §12.2）===")
    add("口径：逐次比较 LCP/INP/CLS，要求灰度版不劣于旧版；版本断言必须全部 MATCH。")
    add("")
    add("run | legacy LCP/INP/CLS | gray LCP/INP/CLS | LCP 不劣化 | 版本断言")
    hits = 0
    pairs = min(len(legacy), len(gray))
    for i in range(pairs):
        a, b = legacy[i], gray[i]
        ok = b["lcp"] <= a["lcp"] and b["inp"] <= a["inp"] and b["cls"] <= a["cls"]
        hits += ok
        add(
            f"{i + 1:>3} | {a['lcp']}/{a['inp']}/{a['cls']} | "
            f"{b['lcp']}/{b['inp']}/{b['cls']} | {ok} | "
            f"{a['variantMatch']}/{b['variantMatch']}"
        )
    lp = {k: p75([r[k] for r in legacy]) for k in ("lcp", "inp", "cls")}
    gp = {k: p75([r[k] for r in gray]) for k in ("lcp", "inp", "cls")}
    all_match = all(r["variantMatch"] for r in legacy + gray)
    matched = sum(1 for r in legacy + gray if r["variantMatch"])
    a_pass = pairs >= vitals["runs"] and hits == pairs and all_match
    add("")
    add(f"逐次三项全不劣化：{hits}/{pairs}；版本断言 MATCH：{matched}/{len(legacy) + len(gray)}")
    add(f"p75 legacy = LCP {lp['lcp']} / INP {lp['inp']} / CLS {lp['cls']}")
    add(f"p75 gray   = LCP {gp['lcp']} / INP {gp['inp']} / CLS {gp['cls']}")
    add(
        f"p75 差值   = LCP {round(lp['lcp'] - gp['lcp'], 1)} ms / "
        f"INP {round(lp['inp'] - gp['inp'], 1)} ms / CLS {round(lp['cls'] - gp['cls'], 4)}"
    )
    add(f"[A] 相对无劣化：{mark(a_pass)}")
    add("")

    # ---- B. 绝对预算（分支 1，如实保留 FAIL） ----
    add("=== B. 绝对预算：B3 验收标准分支 1（03 §8 / 主方案 §10.2）===")
    b_detail = {}
    for key, label in (("lcp", "LCP ≤ 2500 ms"), ("inp", "INP ≤ 200 ms"), ("cls", "CLS ≤ 0.1")):
        ok = gp[key] is not None and gp[key] <= LIMITS[key]
        b_detail[key] = ok
        add(f"  gray p75 {key.upper()} = {gp[key]}  目标 {label}  → {mark(ok)}")
    b_pass = all(b_detail.values()) and lp["lcp"] is not None
    add(f"  （旧版 LCP p75 = {lp['lcp']} ms，同样超预算；偏差来自共享公共壳，见 16 · L11 整改项）")
    add(f"[B] 分支 1 绝对预算：{mark(b_pass)}")
    add("  说明：分支 1 FAIL 为如实记录，不因分支 2 签认而改写为达标或修改 03 §8 阈值；")
    add("        绝对 LCP 复核顺延至 B11 退场 Semantic UI 后（16 §5 触发条件 1）。")
    add("")

    # ---- B2. 分支 2（经批准的服务端基线偏差整改项） ----
    signoff_ok, signoff = read_signoff()
    add("=== B2. B3 验收标准分支 2：『与经批准的服务端基线偏差有整改项』===")
    add(f"  整改项文档 16-l11-remediation.md：{'已交付' if REMEDIATION.is_file() else '未交付'}")
    add(f"  签认记录 11-review-signoff.md §9：{'已交付' if SIGNOFF_DOC.is_file() else '未交付'}")
    add(f"  治理可行性实测 l11-probe.json：{'已交付' if PROBE_JSON.is_file() else '未交付'}")
    if signoff_ok:
        add(f"  书面签认：{signoff.get('decided_at')} / {signoff.get('decided_by')} / 「{signoff.get('decision_label')}」")
        add(f"  同一签认人（G1={signoff.get('g1_signed_at')}）：{signoff.get('signatory_same_as_g1')}")
        add(f"  代理自批：{signoff.get('agent_self_approval')}（必须为 false）")
        add(f"  机器可读记录：{SIGNOFF_JSON.relative_to(ROOT)}")
    else:
        add("  书面签认：N/A —— 签认记录缺失或字段校验未通过（fail-closed，不视为已批准）")
    b2_pass = signoff_ok and REMEDIATION.is_file() and SIGNOFF_DOC.is_file() and PROBE_JSON.is_file()
    add(f"[B2] 分支 2 经批准的整改项：{mark(b2_pass)}")
    add("")

    # ---- C. 产物预算 ----
    add("=== C. 现代入口产物预算（03 §8）===")
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    files: list[str] = []
    for entry in manifest.values():
        files.append(entry["file"])
        files.extend(entry.get("css", []))
        for asset in entry.get("assets", []):
            files.append(asset)
    files = sorted(set(files))
    missing = [f for f in files if not (ASSETS / f).is_file()]
    raw_total = sum((ASSETS / f).stat().st_size for f in files if (ASSETS / f).is_file())
    add(f"  manifest 产物文件：{len(files)} 个，缺失 {len(missing)} 个")
    add(f"  新增资源 raw 合计：{raw_total} B（上限 {RAW_TOTAL_LIMIT} B / 98 KiB）→ {mark(0 < raw_total <= RAW_TOTAL_LIMIT)}")
    drift = raw_total - W1_ARCHIVED_TOTAL_RAW
    add(f"  与 W1 归档 {W1_ARCHIVED_TOTAL_RAW} B 的漂移：{drift:+d} B（仅记录，不参与判定；产物重建属正常）")
    add(
        f"  初始 JS gzip：W1 归档实测 {W1_ARCHIVED_INITIAL_JS_GZIP} B ≤ {JS_GZIP_LIMIT} B；"
        "当前产物 gzip 由 CI 的 npm run check:bundle 独立保证"
    )
    c_pass = not missing and 0 < raw_total <= RAW_TOTAL_LIMIT
    add(f"[C] 产物预算：{mark(c_pass)}")
    add("")

    # ---- D. P0 缺陷（dev 预演） ----
    add("=== D. 无 P0 缺陷（dev 预演口径，B3 验收标准）===")
    err_total = sum(
        len(r["consoleErrors"]) + len(r["pageErrors"]) + len(r["failedResources"])
        for r in legacy + gray
    )
    add(f"  10 次运行合计：consoleErr / pageErr / 资源 4xx·5xx = {err_total} 条")
    add(f"  configRestored = {vitals['configRestored']}（开关已恢复全关，无灰度残留）")
    d_pass = err_total == 0 and vitals["configRestored"]
    add(f"[D] 核心路径零未处理异常 / 零 404 / 零挂载错误：{mark(d_pass)}")
    add("")

    # ---- E. 监控与告警可用 ----
    add("=== E. 监控与告警可用（13 · M1–M13 / A-*）===")
    if ALERTS_JSON.is_file():
        alerts = json.loads(ALERTS_JSON.read_text(encoding="utf-8"))
        rules = alerts.get("rules", [])
        triggered = [r["id"] for r in rules if r.get("triggered")]
        m = alerts.get("metrics", {})
        add(f"  规则总数：{len(rules)}；真实触发：{', '.join(triggered) if triggered else '（无）'}")
        add(f"  遥测事件：{m.get('total_events')}；page_view：{m.get('page_views')}；LCP p75：{m.get('lcp')} ms (n={m.get('lcp_n')})")
        add(f"  JS 错误 / 资源失败 / 挂载错误：{m.get('js_errors')} / {m.get('resource_errors')} / {m.get('mount_errors')}")
        e_pass = len(rules) == 10 and "A-LCP" in triggered and m.get("total_events", 0) > 0
        add("  说明：A-LCP 真实触发是『告警链路可用』的证明，同时如实报告了 LCP 未达标；")
        add("        分支 2 放行后该告警保持启用、不静默、不调参。")
    else:
        e_pass = False
        add("  [SKIP] 缺少 dashboard/alerts.json，请先运行 monitor-dashboard.py")
    add(f"[E] 监控与告警可用：{mark(e_pass)}")
    add("")

    # ---- F/G. 不可自动判定项（生产放量与终验前置） ----
    add("=== F. 真实灰度窗口（M9 JS 错误率 / M10 API 失败率 / M12 回退率）===")
    add("  N/A —— 需真实用户流量的灰度窗口；dev 单浏览器 0/10 为演练值，不视为已测。")
    add("  定位：生产全量放量与 W5 终验的独立前置，不因分支 2 签认而免除或伪造。")
    add("=== G. 生产只读观测 p75（03 §7 M7 / §8 生产复核项）===")
    add("  N/A —— 需 V5 造数 + 生产真实网络 / CDN / 缓存；本机 dev 预演值不得冒充。")
    add("  定位：生产全量放量与 W5 终验的独立前置，不因分支 2 签认而免除或伪造。")
    add("")

    # ---- 结论 ----
    released = a_pass and b2_pass and c_pass and d_pass and e_pass
    add("=== 结论 ===")
    add(f"  [B]  分支 1（绝对预算达标）：{mark(b_pass)}  ← 如实保留，不改写为达标")
    add(f"  [B2] 分支 2（经批准的整改项）：{mark(b2_pass)}")
    if released:
        add("  G2 门禁：放行（分支 2，有条件）；W2（B5/B6）解锁，可开工。")
        add("  依据：2026-11-21 12:14 项目所有者书面签认「采用分支 2」（11 §9 / 16 §6.1）")
        add("        + A 相对无劣化 5/5 + C 产物预算 + D 无 P0 + E 告警可用。")
    else:
        add("  G2 门禁：未放行；W2（B5/B6）继续冻结。")
        add("  原因：A / B2 / C / D / E 中存在 FAIL 或签认记录校验未通过（fail-closed）。")
    add("  生产全量灰度：未放行。")
    add("  绝对 LCP 复核：B11 退场 Semantic UI 后（16 §5 触发条件 1）。")
    add("  独立前置（生产放量与 W5 终验；不免除、不伪造、不视为已测）：")
    add("    ① V5 造数后重采 p75；② 生产只读观测复核；③ 真实灰度窗口 M9/M10/M12；")
    add("    ④ V4 301 HTTP 实测与 P7 XFF 补丁灰度。")
    add("  A-LCP 告警：保持启用、不静默、不调参；看板继续如实显示超标。")
    add("  本脚本按已签认口径判定，不修改任何冻结阈值、不伪造生产数据、不代行批准。")

    text = "\n".join(lines) + "\n"
    OUT.write_text(text, encoding="utf-8")
    print(text)
    print(f"报告：{OUT}")
    return 0, released


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成 G2 门禁可自动核查证据")
    parser.add_argument(
        "--fail-on-gate",
        action="store_true",
        help="若 G2 未放行或证据不完整则 exit 1（值守模式）",
    )
    args = parser.parse_args()
    rc, released = main()
    if args.fail_on_gate:
        sys.exit(0 if (rc == 0 and released) else 1)
    sys.exit(rc)
