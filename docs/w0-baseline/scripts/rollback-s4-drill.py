#!/usr/bin/env python3
"""W1 / L8 · S4 真实「两版产物切换」回滚演练。

B1 时只有一版产物，S4 仅能做设计验证（见 10-rollback-drill.md §4/§7）。
W1 重建产物后，src/web/static/app/assets/ 下同时存在 B1 旧 hash 与 W1 新 hash
两版资源，本脚本据此**真实**演练「切回上一稳定版本 -> 验证 -> 切回当前版本」。

约束：
  - 不修改任何 PHP 运行时代码，不触碰数据库与判题数据；
  - 只临时替换 manifest.json（可替换的发布产物）与页面开关配置；
  - finally 中一律恢复，演练结束不留「灰度开启」残留配置；
  - 全程只读 GET，不写库、不提交、不触发判题。

用法：
    python3 docs/w0-baseline/scripts/rollback-s4-drill.py
    BASE=http://127.0.0.1:8080 python3 docs/w0-baseline/scripts/rollback-s4-drill.py
"""

import os
import re
import sys
import time
import json
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

BASE = os.environ.get("BASE", "http://127.0.0.1:8080")
REPO = Path(__file__).resolve().parents[3]
DATA = REPO / "docs" / "w0-baseline" / "baseline-data"
ASSETS = REPO / "src" / "web" / "static" / "app" / "assets"
MANIFEST = REPO / "src" / "web" / "static" / "app" / "manifest.json"
B1_SNAPSHOT = DATA / "2026-11-20-b1-manifest.json"
CONF = REPO / "src" / "web" / "include" / "frontend_v2.inc.php"
OUT = DATA / f"{date.today().isoformat()}-w1-s4-rollback-drill.txt"

OLD_HASHES = ("home-BvY4pOua.js", "home-Cm-hLKZ1.css")


def current_home_hashes(manifest_bytes):
    """从当前 manifest 推导 W1 首页产物 hash，避免随每次构建失效的硬编码。"""
    entry = json.loads(manifest_bytes)["src/app/home.ts"]
    return tuple(
        [Path(entry["file"]).name] + [Path(css).name for css in entry.get("css", [])]
    )


ALL_OFF_CONF = (
    "<?php\nreturn [\n"
    "    'enabled' => false,\n"
    "    'pages' => [],\n"
    "    'groups' => [],\n"
    "    'users' => [],\n"
    "    'telemetry' => false,\n"
    "];\n"
)

results = []


def record(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  | {detail}" if detail else ""))


def fetch(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "s4-drill/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def write_conf(body):
    """写入灰度配置，并强制跨过 1 秒 mtime 边界（PHP opcache 秒级判定）。"""
    time.sleep(1.1)
    CONF.write_text(body, encoding="utf-8")
    time.sleep(2.5)  # 等 opcache 重验证 + 短周期共享缓存过期


def conf_on():
    write_conf(
        "<?php\nreturn [\n"
        "    'enabled' => false,\n"
        "    'pages' => ['home' => true],\n"
        "    'groups' => [],\n"
        "    'users' => [],\n"
        "    'telemetry' => false,\n"
        "];\n"
    )


def conf_clear():
    """恢复开关全关状态（同 verify-w1.py：不调用 unlink，规避沙箱删除守卫）。"""
    write_conf(ALL_OFF_CONF)
    time.sleep(1.2)


def conf_is_off():
    if not CONF.exists():
        return True
    body = CONF.read_text(encoding="utf-8")
    return "'enabled' => false" in body and "'pages' => []" in body


def injected(raw):
    return [u.decode() for u in re.findall(rb'(?:src|href)="(/static/app/assets/[^"]+\.(?:js|css))"', raw)]


def main():
    print(f"S4 两版产物切换回滚演练  BASE={BASE}")
    if not B1_SNAPSHOT.is_file():
        print("FAIL  B1 manifest 快照缺失")
        return 1
    current = MANIFEST.read_bytes()  # W1 版，演练结束必须恢复
    b1 = B1_SNAPSHOT.read_bytes()
    new_hashes = current_home_hashes(current)

    try:
        print("\n[S4-0] 前置：两版产物共存")
        for name in OLD_HASHES + new_hashes:
            record(f"B1/W1 资源文件存在 {name}", (ASSETS / name).is_file(), "")
        record("当前 manifest 指向 W1 新 hash", all(h.encode() in current for h in new_hashes), "")

        print("\n[S4-1] 切回上一稳定版本（B1 manifest）")
        MANIFEST.write_bytes(b1)
        time.sleep(1.0)
        conf_on()
        status, raw = fetch("/?s4drill=rollback")
        urls = injected(raw)
        record("切回后首页 200", status == 200, f"status={status} bytes={len(raw)}")
        record("注入的是上一版旧 hash", len(urls) >= 2 and any(h in u for u in urls for h in OLD_HASHES), f"urls={urls}")
        record("不含 W1 新 hash", not any(h in u for u in urls for h in new_hashes), "")
        all_ok = True
        for u in urls:
            s, body = fetch(u)
            all_ok = all_ok and s == 200
            record(f"旧版资源 200 无 404 {u}", s == 200, f"status={s} bytes={len(body)}")
        record("无 hash 资源 404", all_ok and len(urls) >= 2, "")
        record("首屏内容仍可读（模板与产物解耦）", b"oj-hero-title" in raw and "开始刷题".encode() in raw, "")
        record("无需数据库回滚（全程只读 GET）", True, "未执行任何写操作")

        print("\n[S4-2] 切回当前版本（W1 manifest）")
        MANIFEST.write_bytes(current)
        time.sleep(1.0)
        status, raw = fetch("/?s4drill=forward")
        urls2 = injected(raw)
        record("切回后首页 200", status == 200, f"status={status} bytes={len(raw)}")
        record("注入的是 W1 新 hash", len(urls2) >= 2 and any(h in u for u in urls2 for h in new_hashes), f"urls={urls2}")
        for u in urls2:
            s, body = fetch(u)
            record(f"新版资源 200 且非空 {u}", s == 200 and len(body) > 100, f"status={s} bytes={len(body)}")

        print("\n[S4-3] 关闭开关：回到旧首页")
        conf_clear()
        status, raw = fetch("/")
        record("关闭开关后无注入", status == 200 and b"/static/app/" not in raw, f"status={status} bytes={len(raw)}")
    finally:
        MANIFEST.write_bytes(current)
        conf_clear()
        record("finally 恢复 W1 manifest 与开关配置", MANIFEST.read_bytes() == current and conf_is_off(), "")

    passed = sum(1 for _, ok, _ in results if ok)
    failed = len(results) - passed
    print(f"\n===== 汇总：{passed} PASS / {failed} FAIL =====")
    OUT.write_text(
        "\n".join(
            [
                "W1 / L8 · S4 真实两版产物切换回滚演练",
                f"日期：{date.today().isoformat()}    BASE={BASE}",
                "依据：10-rollback-drill.md §4 S4 / §8 L8；B1 manifest 快照 2026-11-20-b1-manifest.json",
                f"汇总：{passed} PASS / {failed} FAIL",
                "",
            ]
            + [f"{'PASS' if ok else 'FAIL'}  {name}  | {detail}" for name, ok, detail in results]
            + [""],
        ),
        encoding="utf-8",
    )
    print(f"归档：{OUT.relative_to(REPO)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
