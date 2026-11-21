#!/usr/bin/env python3
"""W1（B2 / B3 / B4）黑盒验收：开关零变化、灰度首页、回滚、API 契约头、D6/D7、产物内容有效性。

复用 B1 验收的临时开关配置机制（finally 中恢复），不修改任何运行时代码之外的内容。
T7 会真实 GET 灰度页注入的 JS/CSS 并校验其内容，防止「占位产物混入却仍全 PASS」。
用法：

    python3 docs/w0-baseline/scripts/verify-w1.py
    BASE=http://127.0.0.1:8080 python3 docs/w0-baseline/scripts/verify-w1.py

输出归档到 docs/w0-baseline/baseline-data/<date>-w1-verification.txt。
"""

import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

BASE = os.environ.get("BASE", "http://127.0.0.1:8080")
REPO = Path(__file__).resolve().parents[3]
DATA = REPO / "docs" / "w0-baseline" / "baseline-data"
PRE = DATA / "pre-b1-html"
CONF = REPO / "src" / "web" / "include" / "frontend_v2.inc.php"
WEB = REPO / "src" / "web"

PAGES = {
    "home": "/",
    "problemset": "/pages/problem/problemset.php",
    "problem": "/pages/problem/problem.php?id=1000",
}

results = []


def record(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  | {detail}" if detail else ""))


def fetch(path, method="GET", body=None, headers=None):
    hdr = {"User-Agent": "w1-verify/1.0"}
    if headers:
        hdr.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8") if isinstance(body, (dict, list)) else body
        hdr.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(BASE + path, data=data, headers=hdr, method=method)
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), exc.read()


def normalize(raw):
    """与 B1 / B0 完全一致的归一化口径：剥离缓存标记后去掉响应末尾连续空白。"""
    s = re.sub(rb"<!--\s*not\s+cached\s*-->", b"", raw)
    s = re.sub(rb"<!--\s*cached\s*-->", b"", s)
    s = re.sub(rb"<!--\s*ssr time[^>]*-->", b"", s)
    s = re.sub(rb"[ \t\r\n]+$", b"", s)
    return s


def sha(b):
    return hashlib.sha256(b).hexdigest()


def conf_body(pages):
    items = ", ".join(f"'{k}' => {str(v).lower()}" for k, v in pages.items())
    return (
        "<?php\nreturn [\n"
        "    'enabled' => false,\n"
        f"    'pages' => [{items}],\n"
        "    'groups' => [],\n"
        "    'users' => [],\n"
        "    'telemetry' => false,\n"
        "];\n"
    )


def write_conf(body):
    """写入灰度配置，并强制跨过 1 秒 mtime 边界。

    PHP opcache 以秒级 mtime 判断 include 文件是否变更；若上一次 include 与
    本次覆写落在同一秒，opcache 会继续返回旧编译结果，导致灰度开关看似未生效。
    """
    time.sleep(1.1)
    CONF.write_text(body, encoding="utf-8")
    time.sleep(2.5)  # 等 opcache 重验证 + 短周期共享缓存过期


def set_conf(pages):
    write_conf(conf_body(pages))


def clear_conf():
    """恢复开关全关状态。

    不调用 unlink()：本机 WorkBuddy 沙箱的批量删除守卫会在删除次数超阈值时
    直接终止进程，导致验收脚本中途退出并留下「灰度开启」的脏配置。
    写入显式全关配置与「文件不存在」在 frontend_v2_config() 中等价
    （defaults 即 enabled=false / pages=[]），且不受删除守卫影响。
    """
    write_conf(conf_body({}))
    time.sleep(1.2)


def json_ok(raw):
    try:
        return json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None


def t1_off_baseline():
    print("\n[T1] 开关全关：3 页 HTML 与 W0 基线零差异（G1 延续）")
    for name, path in PAGES.items():
        status, _, raw = fetch(path)
        baseline = (PRE / f"{name}.html").read_bytes()
        a, b = normalize(baseline), normalize(raw)
        ok = status == 200 and a == b
        record(
            f"T1 {name} 零差异",
            ok,
            f"status={status} base={sha(a)[:12]} now={sha(b)[:12]} bytes={len(raw)}",
        )
        record(f"T1 {name} 无注入", b"/static/app/" not in raw, "")
    _, headers, _ = fetch(PAGES["home"])
    cc = headers.get("Cache-Control", "")
    record("T1 全关无灰度缓存头", "private" not in cc.lower() and "max-age=0" not in cc.lower(), f"Cache-Control={cc or '-'}")


def t2_gray_home():
    print("\n[T2] 灰度开启 home：新版首屏 / 注入 / no-store / 无 JS 可读 / 按页隔离")
    try:
        set_conf({"home": True})
        status, headers, raw = fetch("/?w1verify=gray")
        cc = headers.get("Cache-Control", "")
        record("T2 首页 200", status == 200, f"status={status} bytes={len(raw)}")
        record("T2 新版模板生效", b"oj-v2 oj-home" in raw and b"oj-hero-title" in raw, "")
        record("T2 注入 JS+CSS", b'/static/app/assets/' in raw and b'.js"' in raw and b'.css"' in raw, "")
        record("T2 挂载点存在", b"frontend-v2-root" in raw, "")
        record("T2 private, no-store", "private" in cc.lower() and "no-store" in cc.lower(), f"Cache-Control={cc or '-'}")
        # 无 JavaScript 时首屏内容仍可读：服务端输出的文字与链接
        for label, needle in [
            ("Hero CTA", "开始刷题".encode()),
            ("比赛区", "近期比赛".encode()),
            ("本月之星区", "本月之星".encode()),
            ("轮播图", b"/image/slide0.jpg"),
            ("空态文案", "暂无进行中的比赛".encode()),
        ]:
            record(f"T2 无 JS 可读：{label}", needle in raw, "")
        _, _, raw_ps = fetch("/pages/problem/problemset.php?w1verify=gray")
        record("T2 题库页不注入（按页隔离）", b"/static/app/" not in raw_ps, "")
    finally:
        clear_conf()


def t3_rollback():
    print("\n[T3] 关闭开关：立即回旧首页，3 页回到基线，无残留注入")
    for i in range(3):
        status, _, raw = fetch(PAGES["home"])
        record(f"T3 第{i + 1}次首页无注入", status == 200 and b"/static/app/" not in raw, "")
    for name, path in PAGES.items():
        _, _, raw = fetch(path)
        ok = normalize(raw) == normalize((PRE / f"{name}.html").read_bytes())
        record(f"T3 {name} 回到基线", ok, "")


def t4_api_v1():
    print("\n[T4] /api/v1 四个端点：JSON 头 / no-store / 字段 / 统一错误结构")
    status, headers, raw = fetch("/api/v1/session.php")
    obj = json_ok(raw)
    record("T4 session 200 + JSON", status == 200 and "application/json" in headers.get("Content-Type", ""), f"status={status}")
    record("T4 session private, no-store", "no-store" in headers.get("Cache-Control", "").lower(), "")
    record("T4 SessionDTO 字段", isinstance(obj, dict) and obj.get("authenticated") is False and obj.get("csrf_endpoint") == "/api/csrf.php", "")
    record("T4 session 不含完整 SESSION", isinstance(obj, dict) and set(obj.keys()) <= {"authenticated", "user_id", "nick", "roles", "preferences", "csrf_endpoint"}, "")

    status, headers, raw = fetch("/api/v1/home.php")
    obj = json_ok(raw)
    record("T4 home 200 + JSON", status == 200 and "application/json" in headers.get("Content-Type", ""), f"status={status}")
    record("T4 home private, no-store", "no-store" in headers.get("Cache-Control", "").lower(), "")
    record("T4 HomeDTO 字段", isinstance(obj, dict) and set(obj.keys()) == {"site_name", "contests", "carousel", "monthly_stars", "generated_at"}, "")
    record("T4 site_name 取 $OJ_NAME（dev=MYOJ-DEV）", isinstance(obj, dict) and obj.get("site_name") == "MYOJ-DEV", f"site_name={obj.get('site_name') if isinstance(obj, dict) else '-'}")
    record("T4 轮播探测到根绝对路径", isinstance(obj, dict) and bool(obj.get("carousel")) and obj["carousel"][0]["image"].startswith("/image/"), "")

    status, headers, raw = fetch("/api/v1/submission.php?sid=1")
    obj = json_ok(raw)
    record("T4 不存在提交统一 404", status == 404, f"status={status}")
    record("T4 错误结构", isinstance(obj, dict) and set(obj.keys()) >= {"code", "message", "request_id"} and obj.get("code") == "NOT_FOUND", "")

    status, _, raw = fetch("/api/v1/submission.php")
    obj = json_ok(raw)
    record("T4 缺 sid 返回 400", status == 400 and isinstance(obj, dict) and obj.get("code") == "INVALID_PARAMETER", f"status={status}")

    status, headers, raw = fetch("/api/v1/submission-status-batch.php", method="POST", body={"solution_ids": [1, 2, 3]})
    obj = json_ok(raw)
    record("T4 batch 200 + items/server_time", status == 200 and isinstance(obj, dict) and "items" in obj and "server_time" in obj, f"status={status}")
    record("T4 batch private, no-store", "no-store" in headers.get("Cache-Control", "").lower(), "")

    status, _, raw = fetch("/api/v1/submission-status-batch.php", method="POST", body={"solution_ids": ["abc"]})
    obj = json_ok(raw)
    record("T4 batch 非法参数 400", status == 400 and isinstance(obj, dict) and obj.get("code") == "INVALID_PARAMETER", f"status={status}")

    # D5：JSON 响应不得被服务端共享 HTML 缓存写入（不应出现缓存标记）
    for path in ("/api/v1/session.php", "/api/v1/home.php"):
        _, _, raw = fetch(path)
        record(f"T4 {path} 无共享缓存标记", b"<!-- cached -->" not in raw and b"<!--not cached-->" not in raw, "")


def t5_admin_and_legacy():
    print("\n[T5] D7 后台冒烟 + D6 会话保活/#csrf 静态核对 + 旧 status-ajax 不变")
    for path in ("/admin/", "/admin/problem/problem_list.php"):
        status, _, raw = fetch(path)
        record(f"T5 {path}", status == 200 and b"frontend-v2-root" not in raw and b"/static/app/" not in raw, f"status={status} bytes={len(raw)}")
    footer = (WEB / "theme" / "footer.php").read_text(encoding="utf-8", errors="replace")
    jsphp = (WEB / "theme" / "js.php").read_text(encoding="utf-8", errors="replace")
    record("T5 footer 会话保活 iframe 仍在（D6）", "session.php" in footer or "iframe" in footer, "")
    record("T5 js.php #csrf 注入仍在（D6）", "csrf" in jsphp, "")
    status, _, raw = fetch("/api/status-ajax.php?solution_id=1")
    record("T5 旧 status-ajax 仍为文本协议（非 JSON 错误体）", status == 200 and b'"code"' not in raw, f"status={status} bytes={len(raw)}")


def t6_no_dependency_on_switch():
    print("\n[T6] 开关全关时新 API 仍可用（API 不依赖页面开关）")
    status, _, raw = fetch("/api/v1/home.php")
    record("T6 全关时 home API 200", status == 200 and json_ok(raw) is not None, f"status={status}")


def t7_asset_integrity():
    """真实 GET 灰度页注入的 JS/CSS，校验非空且含 W1 岛屿代码。

    B1 的占位产物（home JS 仅 1 B）曾被注入却仍能通过 T2 的「路径存在」断言；
    本组用例把验收从「有没有注入路径」推进到「注入的资源是不是真产物」。
    """
    print("\n[T7] 注入产物内容有效性：资源 200 / 非空 / 含岛屿代码（防占位产物混入）")
    try:
        set_conf({"home": True})
        status, _, raw = fetch("/?w1verify=assets")
        urls = re.findall(rb'(?:src|href)="(/static/app/assets/[^"]+\.(?:js|css))"', raw)
        record("T7 首页 200 且提取到注入资源", status == 200 and len(urls) >= 2, f"status={status} count={len(urls)}")
        js = [u for u in urls if u.endswith(b".js")]
        css = [u for u in urls if u.endswith(b".css")]
        record("T7 注入 JS/CSS 各至少 1 个", len(js) >= 1 and len(css) >= 1, f"js={len(js)} css={len(css)}")

        bodies = {}
        for u in urls:
            path = u.decode()
            s, _, body = fetch(path)
            bodies[path] = body
            record(f"T7 {path} 200 且非空", s == 200 and len(body) > 100, f"status={s} bytes={len(body)}")

        home_js = b"".join(bodies.get(u.decode(), b"") for u in js)
        home_css = b"".join(bodies.get(u.decode(), b"") for u in css)
        record("T7 home JS 含 Vue 岛屿挂载", b"frontend-v2-root" in home_js, "")
        record("T7 home JS 含轮播增强", b"data-oj-carousel" in home_js, "")
        record("T7 home JS 含倒计时增强", b"data-oj-countdown" in home_js, "")
        record("T7 CSS 含 .oj-v2 作用域令牌", b".oj-v2" in home_css, "")
    finally:
        clear_conf()


def main():
    print(f"W1 验收  BASE={BASE}")
    print(f" REPO={REPO}")
    try:
        t1_off_baseline()
        t2_gray_home()
        t3_rollback()
        t4_api_v1()
        t5_admin_and_legacy()
        t6_no_dependency_on_switch()
        t7_asset_integrity()
    finally:
        clear_conf()
    passed = sum(1 for _, ok, _ in results if ok)
    failed = len(results) - passed
    print(f"\n===== 汇总：{passed} PASS / {failed} FAIL =====")
    out = DATA / f"{date.today().isoformat()}-w1-verification.txt"
    out.write_text(
        "\n".join(
            [f"W1 验收  BASE={BASE}", f"汇总：{passed} PASS / {failed} FAIL", ""]
            + [f"{'PASS' if ok else 'FAIL'}  {name}  | {detail}" for name, ok, detail in results]
            + [""]
        ),
        encoding="utf-8",
    )
    print(f"归档：{out.relative_to(REPO)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
