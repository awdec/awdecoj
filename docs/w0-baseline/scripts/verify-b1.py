#!/usr/bin/env python3
"""W0 / B1 验收（黑盒 HTTP + 资源完整性 + 降级 / 灰度 / 回滚）。

只读为主；唯一对 dev 运行时的写操作是临时创建/删除开关配置与临时损坏 manifest，
二者都在 finally 中恢复。用法：

    python3 docs/w0-baseline/scripts/verify-b1.py
    BASE=http://127.0.0.1:8080 python3 docs/w0-baseline/scripts/verify-b1.py

输出同时归档到 docs/w0-baseline/baseline-data/<date>-b1-verification.txt。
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
MANIFEST = REPO / "src" / "web" / "static" / "app" / "manifest.json"

PAGES = {
    "home": "/",
    "problemset": "/pages/problem/problemset.php",
    "problem": "/pages/problem/problem.php?id=1000",
}

results = []


def record(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  | {detail}" if detail else ""))


def fetch(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "b1-verify/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), exc.read()


def normalize(raw):
    """剥离所有非确定性服务端缓存标记，保证 pre/post 口径一致。

    cache_end.php 在 `<!--not cached-->` 后多带一个换行，而 `<!-- cached -->` /
    `<!-- ssr time ... -->` 标记不带；B0 的 measure-baseline.sh 已把这类
    「<=3 字节且两轮缓存标记不同」判定为确定性缓存标记差异，非测量抖动。
    首页模板并不以 </html> 收尾（结束标签在正文中部，末尾是脚本），因此不能靠
    </html> 截断，只能在剥离全部缓存/计时注释后统一去掉响应末尾连续空白。
    HTML 末尾空白无语义，且 pre/post 同时归一，不影响零差异判定。
    """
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


def set_conf(pages):
    CONF.write_text(conf_body(pages), encoding="utf-8")
    time.sleep(2.5)  # 等 opcache 重验证 + 短周期共享缓存过期


def clear_conf():
    if CONF.exists():
        CONF.unlink()
    time.sleep(1.2)


def t1_baseline_unchanged():
    print("\n[T1] 开关全关：3 页 HTML 与改动前基线逐字节一致")
    for name, path in PAGES.items():
        status, headers, raw = fetch(path)
        baseline = (PRE / f"{name}.html").read_bytes()
        a, b = normalize(baseline), normalize(raw)
        ok = status == 200 and a == b
        record(
            f"T1 {name} 零差异",
            ok,
            f"status={status} base={sha(a)[:12]} now={sha(b)[:12]} bytes={len(raw)}",
        )
        record(f"T1 {name} 无注入", b"/static/app/" not in raw, "不含 /static/app/")
    _, headers, _ = fetch(PAGES["home"])
    cc = headers.get("Cache-Control", "")
    # PHP session 默认就发 no-store, no-cache, must-revalidate；灰度头独有特征是 private + max-age=0。
    # 全关时只要不出现这两个特征，即证明 frontend_v2_prepare() 未介入。
    no_gray_marker = "private" not in cc.lower() and "max-age=0" not in cc.lower()
    record("T1 全关未注入灰度缓存头", no_gray_marker, f"Cache-Control={cc or '-'}")


def t2_assets():
    print("\n[T2] 产物可访问且内容非空")
    if not MANIFEST.exists():
        record("T2 manifest 存在", False, str(MANIFEST))
        return
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    files = set()
    for entry in data.values():
        if isinstance(entry, dict) and isinstance(entry.get("file"), str):
            files.add(entry["file"])
        for css in entry.get("css", []) if isinstance(entry, dict) else []:
            if isinstance(css, str):
                files.add(css)
        for imp in entry.get("imports", []) if isinstance(entry, dict) else []:
            node = data.get(imp, {})
            for css in node.get("css", []):
                if isinstance(css, str):
                    files.add(css)
    record("T2 manifest 入口数", len(data) == 3, f"{len(data)} 个入口")
    for rel in sorted(files):
        status, _, raw = fetch("/static/app/" + rel)
        record(f"T2 {rel}", status == 200 and len(raw) > 0, f"status={status} bytes={len(raw)}")


def t3_admin_smoke():
    print("\n[T3] 后台代表性页面冒烟（D7）")
    for path in ("/admin/", "/admin/problem/problem_list.php"):
        status, _, raw = fetch(path)
        record(
            f"T3 {path}",
            status == 200 and b"frontend-v2-root" not in raw and b"/static/app/" not in raw,
            f"status={status} bytes={len(raw)}",
        )


def t4_gray_page():
    print("\n[T4] 灰度开启 home：注入资源 / no-store / 按页面隔离")
    try:
        set_conf({"home": True})
        # 用唯一 query 绕过 dev 服务端共享缓存，确定性验证 loader
        status, headers, raw = fetch("/?b1verify=gray")
        has_js = b'/static/app/assets/' in raw and b'.js"' in raw
        has_css = b'/static/app/assets/' in raw and b'.css"' in raw
        cc = headers.get("Cache-Control", "")
        record("T4 首页注入 JS+CSS", status == 200 and has_js and has_css, f"status={status}")
        record("T4 首页 private, no-store", "no-store" in cc.lower(), f"Cache-Control={cc or '-'}")
        record("T4 挂载点存在", b"frontend-v2-root" in raw, "")
        _, _, raw_ps = fetch("/pages/problem/problemset.php?b1verify=gray")
        record("T4 题库页不注入（按页面隔离）", b"/static/app/" not in raw_ps, "")

        # 用标准 URL（真实共享缓存键）访问命中页。若命中页把「注入版」写进共享缓存，
        # T6 关开关后读同一 URL 就会串到注入版；frontend_v2_prepare() 撤销 $cache_file 后不会。
        # 命中页若读到旧共享缓存（cache_start 先于 header 执行）则表现为完整旧模板，属已知时序降级。
        status_sh, _, raw_shared = fetch("/")
        injected = b"/static/app/assets/" in raw_shared
        intact = status_sh == 200 and b"<html" in raw_shared and b"</html>" in raw_shared
        record(
            "T4 共享键首页：注入或完整旧模板",
            injected or intact,
            "命中注入" if injected else "读到旧共享缓存（时序降级，登记 L7）",
        )
    finally:
        clear_conf()


def t5_manifest_corruption():
    print("\n[T5] manifest 损坏：静默降级，旧模板完整渲染，无空白页（D4）")
    original = MANIFEST.read_bytes()
    try:
        set_conf({"home": True})
        MANIFEST.write_bytes(b"{ this is not valid json")
        time.sleep(1.2)
        status, _, raw = fetch("/?b1verify=broken")
        ok = (
            status == 200
            and b"<html" in raw
            and b"</html>" in raw
            and b"/static/app/" not in raw
            and b"frontend-v2-root" not in raw
        )
        record("T5 损坏 manifest 零注入且页面完整", ok, f"status={status} bytes={len(raw)}")
    finally:
        MANIFEST.write_bytes(original)
        clear_conf()


def t6_rollback_and_cache():
    print("\n[T6] 回滚：关开关后无注入残留，3 页回到基线（共享缓存不串页）")
    # 反复请求同一 URL（不带绕过 query），确认服务端共享缓存未残留注入版
    for i in range(3):
        status, _, raw = fetch(PAGES["home"])
        record(f"T6 第{i + 1}次首页无注入", status == 200 and b"/static/app/" not in raw, "")
    for name, path in PAGES.items():
        _, _, raw = fetch(path)
        ok = normalize(raw) == normalize((PRE / f"{name}.html").read_bytes())
        record(f"T6 {name} 回到基线", ok, "")


def main():
    print(f"B1 验收  BASE={BASE}")
    print(f" REPO={REPO}")
    if not CONF.exists():
        print(" 前置：无 frontend_v2.inc.php（默认全关）")
    t1_baseline_unchanged()
    t2_assets()
    t3_admin_smoke()
    t4_gray_page()
    t5_manifest_corruption()
    t6_rollback_and_cache()

    passed = sum(1 for _, ok, _ in results if ok)
    failed = len(results) - passed
    print(f"\n===== 汇总：{passed} PASS / {failed} FAIL =====")

    out = DATA / f"{date.today().isoformat()}-b1-verification.txt"
    out.write_text(
        "\n".join(
            [f"B1 验收  BASE={BASE}", f"汇总：{passed} PASS / {failed} FAIL", ""]
            + [f"{'PASS' if ok else 'FAIL'}  {name}  | {detail}" for name, ok, detail in results]
            + [""]
        ),
        encoding="utf-8",
    )
    print(f"归档：{out.relative_to(REPO)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
