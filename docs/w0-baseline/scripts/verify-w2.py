#!/usr/bin/env python3
"""W2（B5 / B6）黑盒验收：开关零变化、灰度页、按页隔离、API 契约、PDF 边界、产物有效性、回滚。

复用 W1 验收的临时开关配置机制（finally 中恢复），不修改任何运行时代码之外的内容。
T7 会真实 GET 灰度页注入的 JS/CSS 并校验内容，防止「占位产物混入却仍全 PASS」。

已知边界（如实登记，不伪造）：dev 的 problem 表为空（V5 造数受阻），
`problem.php?id=1000` 在入口层即由 theme/error.php 结束，B6 新版详情模板首屏
与 PDF 权限/懒加载的真实 HTTP 实测顺延；本脚本只验证到「开关 + 公共壳注入 +
no-store + 按页隔离」，模板渲染链由 verify-b6.php 契约单测覆盖。

用法：

    python3 docs/w0-baseline/scripts/verify-w2.py
    BASE=http://127.0.0.1:8080 python3 docs/w0-baseline/scripts/verify-w2.py

输出归档到 docs/w0-baseline/baseline-data/<date>-w2-verification.txt。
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


def note(text):
    """登记已知边界 / 顺延项，不混入 PASS/FAIL 汇总。"""
    print(f"  NOTE  {text}")


def fetch(path, method="GET", body=None, headers=None):
    hdr = {"User-Agent": "w2-verify/1.0"}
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
    """与 B1 / W1 完全一致的归一化口径：剥离缓存标记后去掉响应末尾连续空白。"""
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
    """写入灰度配置，并强制跨过 1 秒 mtime 边界（PHP opcache 秒级判定）。"""
    time.sleep(1.1)
    CONF.write_text(body, encoding="utf-8")
    time.sleep(2.5)  # 等 opcache 重验证 + 短周期共享缓存过期


def set_conf(pages):
    write_conf(conf_body(pages))


def clear_conf():
    """恢复开关全关：写显式全关配置（与文件不存在等价），不调用 unlink。"""
    write_conf(conf_body({}))
    time.sleep(1.2)


def json_ok(raw):
    try:
        return json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None


def injected_assets(raw):
    return re.findall(rb'(?:src|href)="(/static/app/assets/[^"]+\.(?:js|css))"', raw)


def t1_off_baseline():
    print("\n[T1] 开关全关：3 页 HTML 与 W0 基线零差异（G1 延续）")
    for name, path in PAGES.items():
        status, _, raw = fetch(path)
        baseline = (PRE / f"{name}.html").read_bytes()
        a, b = normalize(baseline), normalize(raw)
        record(
            f"T1 {name} 零差异",
            status == 200 and a == b,
            f"status={status} base={sha(a)[:12]} now={sha(b)[:12]} bytes={len(raw)}",
        )
        record(f"T1 {name} 无注入", b"/static/app/" not in raw, "")
    _, headers, _ = fetch(PAGES["home"])
    cc = headers.get("Cache-Control", "")
    record("T1 全关无灰度缓存头", "private" not in cc.lower() and "max-age=0" not in cc.lower(), f"Cache-Control={cc or '-'}")


def t2_gray_problemset():
    print("\n[T2] 灰度开启 problemset：新版列表首屏 / 注入 / no-store / 无 JS 可读 / 按页隔离")
    try:
        set_conf({"problemset": True})
        status, headers, raw = fetch("/pages/problem/problemset.php?w2verify=gray")
        cc = headers.get("Cache-Control", "")
        record("T2 列表页 200", status == 200, f"status={status} bytes={len(raw)}")
        record("T2 新版模板生效", b"oj-v2 oj-problemset" in raw and b'id="oj-v2-problemset-app"' in raw, "")
        record("T2 注入 JS+CSS", b"/static/app/assets/" in raw and b'.js"' in raw and b'.css"' in raw, "")
        record("T2 private, no-store", "private" in cc.lower() and "no-store" in cc.lower(), f"Cache-Control={cc or '-'}")
        for label, needle in [
            ("筛选栏", b"data-oj-pl-form"),
            ("题号直达", b"oj-pl-jump"),
            ("表格", b"oj-pl-table"),
            ("分页", b"oj-pl-pagination"),
            ("空态", "暂无符合条件的题目".encode()),
            ("状态行", "共 0 题".encode()),
        ]:
            record(f"T2 无 JS 可读：{label}", needle in raw, "")

        m = re.search(
            rb'<script type="application/json" id="oj-v2-problemset-data">(.*?)</script>',
            raw,
            re.S,
        )
        data = json_ok(m.group(1)) if m else None
        record("T2 初始数据岛可解析", isinstance(data, dict) and "items" in data and "page" in data, "")
        record(
            "T2 数据岛字段按 ProblemListDTO",
            isinstance(data, dict) and set(data.keys()) == {"items", "page", "contest_context"},
            f"keys={list(data.keys()) if isinstance(data, dict) else '-'}",
        )

        _, _, raw_home = fetch("/?w2verify=gray")
        record("T2 首页不注入（按页隔离）", b"/static/app/" not in raw_home, "")
        _, _, raw_detail = fetch("/pages/problem/problem.php?id=1000&w2verify=gray")
        record("T2 详情页不注入（按页隔离）", b"/static/app/" not in raw_detail, "")
    finally:
        clear_conf()


def t3_gray_problem():
    print("\n[T3] 灰度开启 problem：开关 / 公共壳注入 / no-store / 按页隔离")
    try:
        set_conf({"problem": True})
        status, headers, raw = fetch("/pages/problem/problem.php?id=1000&w2verify=gray")
        cc = headers.get("Cache-Control", "")
        record("T3 详情页 200", status == 200, f"status={status} bytes={len(raw)}")
        record("T3 公共壳注入新资源", b"/static/app/assets/" in raw, f"assets={len(injected_assets(raw))}")
        record("T3 private, no-store", "private" in cc.lower() and "no-store" in cc.lower(), f"Cache-Control={cc or '-'}")
        _, _, raw_list = fetch("/pages/problem/problemset.php?w2verify=gray")
        record("T3 列表页不注入（按页隔离）", b"/static/app/" not in raw_list, "")
        note(
            "dev 的 problem 表为空（V5 造数受阻），problem.php?id=1000 在入口层即由 "
            "theme/error.php 结束；B6 新版详情模板首屏、PDF 权限与懒加载的真实 HTTP "
            "实测顺延（不伪造），由 verify-b6.php 契约单测 + 模板静态核对覆盖。"
        )
    finally:
        clear_conf()


def t4_api_b5():
    print("\n[T4] /api/v1/problems.php：JSON 头 / no-store / ProblemListDTO / 错误结构 / 无缓存标记")
    status, headers, raw = fetch("/api/v1/problems.php")
    obj = json_ok(raw)
    record("T4 200 + application/json", status == 200 and "application/json" in headers.get("Content-Type", ""), f"status={status}")
    record("T4 private, no-store", "no-store" in headers.get("Cache-Control", "").lower(), "")
    record("T4 X-Content-Type-Options: nosniff", headers.get("X-Content-Type-Options", "") == "nosniff", "")
    record("T4 ProblemListDTO 字段", isinstance(obj, dict) and set(obj.keys()) == {"items", "page", "contest_context"}, f"keys={list(obj.keys()) if isinstance(obj, dict) else '-'}")
    record("T4 PageMeta 字段", isinstance(obj, dict) and isinstance(obj.get("page"), dict) and set(obj["page"].keys()) == {"page", "page_size", "total", "total_unknown"}, "")
    record("T4 无共享缓存标记", b"<!-- cached -->" not in raw and b"<!--not cached-->" not in raw, "")

    status, _, raw = fetch("/api/v1/problems.php?title=%E4%B8%A4&page=2")
    obj = json_ok(raw)
    record("T4 筛选 + 分页参数 200", status == 200 and isinstance(obj, dict), f"status={status}")
    record("T4 page 下限钳制与回显", isinstance(obj, dict) and obj.get("page", {}).get("page") == 2, f"page={obj.get('page', {}).get('page') if isinstance(obj, dict) else '-'}")

    status, _, raw = fetch("/api/v1/problems.php", method="POST", body={})
    obj = json_ok(raw)
    record("T4 非 GET 返回 400", status == 400 and isinstance(obj, dict) and obj.get("code") == "INVALID_PARAMETER", f"status={status}")
    record("T4 错误结构含 request_id", isinstance(obj, dict) and set(obj.keys()) >= {"code", "message", "request_id"}, "")
    note("dev 的 problem 表为空（V5 造数受阻），列表 DTO 实测为 items=[] / total=0；字段契约与筛选分发已验证，真实数据行回归顺延。")


def t5_api_b6():
    print("\n[T5] /api/v1/problem.php：统一错误结构 / 参数校验 / no-store")
    status, headers, raw = fetch("/api/v1/problem.php?id=1000")
    obj = json_ok(raw)
    record("T5 不存在题目统一 404", status == 404 and isinstance(obj, dict) and obj.get("code") == "NOT_FOUND", f"status={status}")
    record("T5 404 也带 no-store", "no-store" in headers.get("Cache-Control", "").lower(), "")
    record("T5 错误结构含 request_id", isinstance(obj, dict) and set(obj.keys()) >= {"code", "message", "request_id"}, "")

    status, _, raw = fetch("/api/v1/problem.php")
    obj = json_ok(raw)
    record("T5 缺 id/cid-pid 返回 400", status == 400 and isinstance(obj, dict) and obj.get("code") == "INVALID_PARAMETER", f"status={status}")

    status, _, raw = fetch("/api/v1/problem.php?id=0")
    obj = json_ok(raw)
    record("T5 id<=0 返回 404", status == 404 and isinstance(obj, dict) and obj.get("code") == "NOT_FOUND", f"status={status}")

    status, _, raw = fetch("/api/v1/problem.php", method="POST", body={})
    obj = json_ok(raw)
    record("T5 非 GET 返回 400", status == 400 and isinstance(obj, dict) and obj.get("code") == "INVALID_PARAMETER", f"status={status}")
    note("dev 无真实题目，ProblemDTO 的 sections / samples / pdf / permissions 真实载荷由 verify-b6.php 纯函数契约单测覆盖。")


def t6_pdf_and_rollback():
    print("\n[T6] PDF 边界 + 关闭开关回滚：3 页回到基线、无残留注入")
    # 题目不存在时，PDF URL 在入口层即被 theme/error.php 截断（旧行为），
    # 不因灰度开关而改变；验证「不会被误当成 v2 详情 HTML 输出」。
    for conf_pages, label in [({}, "全关"), ({"problem": True}, "灰度开")]:
        try:
            set_conf(conf_pages)
            status, headers, raw = fetch("/pages/problem/problem.php?id=1000&statement_pdf=1&w2verify=pdf")
            record(
                f"T6 {label} PDF URL 不返回 v2 详情模板",
                b"oj-v2 oj-problem" not in raw and b"oj-v2-problem-data" not in raw,
                f"status={status} ctype={headers.get('Content-Type', '-')}",
            )
            record(f"T6 {label} PDF URL 非 application/pdf 伪造", "application/pdf" not in headers.get("Content-Type", ""), "")
        finally:
            clear_conf()

    for i in range(3):
        status, _, raw = fetch(PAGES["problemset"])
        record(f"T6 第{i + 1}次列表页无注入", status == 200 and b"/static/app/" not in raw, "")
    for name, path in PAGES.items():
        _, _, raw = fetch(path)
        record(f"T6 {name} 回到基线", normalize(raw) == normalize((PRE / f"{name}.html").read_bytes()), "")


def t7_asset_integrity():
    """真实 GET 灰度页注入的 JS/CSS，校验非空且含 W2 增强代码（防占位产物混入）。

    注意：Vite 生产构建会 minify 局部标识符，源码里的 mySeq / sanitizedFragment
    在产物中会被重命名，故断言只依赖稳定的字符串字面量（DOM 选择器、sessionStorage key）
    与浏览器全局 API 名（AbortController / DOMPurify / DOMParser / DocumentFragment /
    pushState / popstate）。内层逻辑（迟到响应忽略、消毒流程）由 verify-b5.php /
    verify-b6.php 的源码静态断言覆盖。W1 的 home / Vue runtime chunk 按页隔离，
    不会被列表页 / 详情页注入，不纳入 innerHTML 检查范围。
    """
    print("\n[T7] 注入产物内容有效性：资源 200 / 非空 / 含 B5、B6 增强代码（防占位产物混入）")
    try:
        set_conf({"problemset": True, "problem": True})
        status, _, raw_list = fetch("/pages/problem/problemset.php?w2verify=assets")
        urls_list = injected_assets(raw_list)
        record("T7 列表页 200 且提取到注入资源", status == 200 and len(urls_list) >= 2, f"status={status} count={len(urls_list)}")

        _, _, raw_detail = fetch("/pages/problem/problem.php?id=1000&w2verify=assets")
        urls_detail = injected_assets(raw_detail)
        record("T7 详情页提取到注入资源", len(urls_detail) >= 1, f"count={len(urls_detail)}")

        bodies = {}
        for u in set(urls_list + urls_detail):
            path = u.decode()
            s, _, body = fetch(path)
            bodies[path] = body
            record(f"T7 {path} 200 且非空", s == 200 and len(body) > 100, f"status={s} bytes={len(body)}")

        # 按文件名区分 B5 / B6 专用 chunk，避免把 Vue runtime 混进 innerHTML 断言
        b5_js = b"".join(v for k, v in bodies.items() if k.endswith(".js") and "problemset-" in k)
        b6_js = b"".join(
            v for k, v in bodies.items()
            if k.endswith(".js") and "problem-" in k and "problemset-" not in k
        )
        all_css = b"".join(v for k, v in bodies.items() if k.endswith(".css"))
        record("T7 提取到 B5/B6 两个增强 chunk", len(b5_js) > 100 and len(b6_js) > 100, f"b5={len(b5_js)} b6={len(b6_js)}")
        record(
            "T7 B5 JS 含筛选/请求取消/URL 同步",
            b"data-oj-pl-form" in b5_js and b"AbortController" in b5_js
            and b"pushState" in b5_js and b"popstate" in b5_js,
            "",
        )
        record(
            "T7 B6 JS 含 DOMPurify 消毒链",
            b"DOMPurify" in b6_js and b"DOMParser" in b6_js
            and b"DocumentFragment" in b6_js,
            "",
        )
        record("T7 B6 JS 含 B9 上下文保留", b"oj-v2-problem-context" in b6_js, "")
        record("T7 B5/B6 注入 JS 零 innerHTML", b"innerHTML" not in b5_js + b6_js, "")
        record("T7 CSS 含 .oj-v2 作用域令牌", b".oj-v2" in all_css, "")
    finally:
        clear_conf()


def main():
    print(f"W2 验收  BASE={BASE}")
    print(f" REPO={REPO}")
    try:
        t1_off_baseline()
        t2_gray_problemset()
        t3_gray_problem()
        t4_api_b5()
        t5_api_b6()
        t6_pdf_and_rollback()
        t7_asset_integrity()
    finally:
        clear_conf()
    passed = sum(1 for _, ok, _ in results if ok)
    failed = len(results) - passed
    print(f"\n===== 汇总：{passed} PASS / {failed} FAIL =====")
    out = DATA / f"{date.today().isoformat()}-w2-verification.txt"
    out.write_text(
        "\n".join(
            [f"W2 验收  BASE={BASE}", f"汇总：{passed} PASS / {failed} FAIL", ""]
            + [f"{'PASS' if ok else 'FAIL'}  {name}  | {detail}" for name, ok, detail in results]
            + [
                "",
                "已知边界（不伪造、顺延）：",
                "  - dev 的 problem 表为空（V5 造数受阻），B6 新版详情模板首屏、",
                "    PDF 权限与懒加载、真实题目数据行的 HTTP 实测顺延；",
                "    由 verify-b5.php / verify-b6.php 契约单测与模板静态核对覆盖。",
                "  - 绝对 LCP 仍 FAIL、生产全量灰度未放行，不因本验收改变。",
                "",
            ]
        ),
        encoding="utf-8",
    )
    print(f"归档：{out.relative_to(REPO)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
