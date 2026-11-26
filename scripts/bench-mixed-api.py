#!/usr/bin/env python3
"""Mixed API + Submission + SSE benchmark runner for V1.0 R4."""

from __future__ import annotations

import http.cookiejar
import json
import math
import os
import sys
import threading
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("OJ_BASE_URL", "http://127.0.0.1:8080").rstrip("/")
USERNAME = os.environ.get("OJ_TEST_USERNAME", "admin")
PASSWORD = os.environ.get("OJ_TEST_PASSWORD", "admin_dev_password")

CPP_AC = "#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<'\\n';}\n"
PY_AC = "import sys\na, b = map(int, sys.stdin.read().split())\nprint(a + b)\n"


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, math.ceil(p * len(ordered)) - 1))
    return ordered[idx]


def login_cookie() -> str:
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    req = urllib.request.Request(
        f"{BASE_URL}/api/v1/auth/login",
        data=json.dumps({"username": USERNAME, "password": PASSWORD}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with opener.open(req, timeout=10) as resp:
        assert resp.status == 200, f"login failed: {resp.status}"
    cookies = [f"{c.name}={c.value}" for c in jar]
    if not cookies:
        raise RuntimeError("missing auth session cookies from /api/v1/auth/login")
    return "; ".join(cookies)


def timed_get(path: str, cookie: str) -> tuple[int, float]:
    req = urllib.request.Request(f"{BASE_URL}{path}", headers={"Cookie": cookie})
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            _ = resp.read()
            return resp.status, (time.perf_counter() - t0) * 1000.0
    except urllib.error.HTTPError as err:
        _ = err.read()
        return err.code, (time.perf_counter() - t0) * 1000.0


def run_sse_submission(cookie: str, use_python: bool) -> dict[str, float | str]:
    payload = {
        "problemId": 1,
        "language": "python3" if use_python else "cpp20",
        "sourceCode": PY_AC if use_python else CPP_AC,
    }
    req = urllib.request.Request(
        f"{BASE_URL}/api/v1/submissions",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Cookie": cookie},
        method="POST",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=10) as resp:
        create_ms = (time.perf_counter() - t0) * 1000.0
        assert resp.status == 202, f"unexpected create status {resp.status}"
        payload_resp = json.loads(resp.read().decode())
        sub_id = payload_resp.get("submissionId") or payload_resp["id"]

    sse_req = urllib.request.Request(
        f"{BASE_URL}/api/v1/submissions/{sub_id}/events",
        headers={"Cookie": cookie, "Accept": "text/event-stream"},
    )
    t_sse = time.perf_counter()
    first_byte_ms = None
    finished = False
    verdict = ""
    with urllib.request.urlopen(sse_req, timeout=30) as resp:
        assert resp.status == 200, f"SSE status {resp.status}"
        while True:
            line = resp.readline()
            if not line:
                break
            if first_byte_ms is None:
                first_byte_ms = (time.perf_counter() - t_sse) * 1000.0
            decoded = line.decode("utf-8", errors="replace").strip()
            if decoded.startswith("data:"):
                raw_json = decoded[5:].strip()
                try:
                    ev = json.loads(raw_json)
                    if ev.get("status") == "FINISHED":
                        finished = True
                        verdict = str(ev.get("verdict", ""))
                        break
                except json.JSONDecodeError:
                    pass
    total_sse_ms = (time.perf_counter() - t_sse) * 1000.0
    assert finished, f"SSE stream for {sub_id} ended before FINISHED"
    return {
        "createMs": create_ms,
        "sseTtfbMs": first_byte_ms or total_sse_ms,
        "sseCompleteMs": total_sse_ms,
        "verdict": verdict,
    }


def main() -> int:
    cookie = login_cookie()
    browse_metrics: dict[str, list[float]] = {
        "problems_list": [],
        "problem_detail": [],
        "judge_activity": [],
    }
    errors: list[str] = []
    lock = threading.Lock()
    stop_at = time.monotonic() + 10.0

    def browse_worker() -> None:
        while time.monotonic() < stop_at:
            for key, path in [
                ("problems_list", "/api/v1/problems?page=1&pageSize=6"),
                ("problem_detail", "/api/v1/problems/a-plus-b"),
                ("judge_activity", "/api/v1/stats/judge-activity"),
            ]:
                status, ms = timed_get(path, cookie)
                with lock:
                    if status != 200:
                        errors.append(f"{key} -> HTTP {status}")
                    else:
                        browse_metrics[key].append(ms)
            time.sleep(0.05)

    threads = [threading.Thread(target=browse_worker, daemon=True) for _ in range(10)]
    for th in threads:
        th.start()

    sse_results: list[dict[str, float | str]] = []
    for i in range(6):
        sse_results.append(run_sse_submission(cookie, use_python=(i % 2 == 1)))

    for th in threads:
        th.join()

    assert not errors, f"browse errors: {errors[:5]}"

    summary = {}
    for key, vals in browse_metrics.items():
        p50 = percentile(vals, 0.50)
        p95 = percentile(vals, 0.95)
        summary[key] = {"count": len(vals), "p50Ms": round(p50, 2), "p95Ms": round(p95, 2)}
        assert p95 < 300.0, f"{key} p95={p95:.2f}ms exceeds 300ms budget"

    create_vals = [float(item["createMs"]) for item in sse_results]
    ttfb_vals = [float(item["sseTtfbMs"]) for item in sse_results]
    complete_vals = [float(item["sseCompleteMs"]) for item in sse_results]
    summary["submission_create"] = {
        "count": len(create_vals),
        "p50Ms": round(percentile(create_vals, 0.50), 2),
        "p95Ms": round(percentile(create_vals, 0.95), 2),
    }
    summary["submission_sse"] = {
        "count": len(sse_results),
        "ttfbP50Ms": round(percentile(ttfb_vals, 0.50), 2),
        "ttfbP95Ms": round(percentile(ttfb_vals, 0.95), 2),
        "e2eP50Ms": round(percentile(complete_vals, 0.50), 2),
        "e2eP95Ms": round(percentile(complete_vals, 0.95), 2),
        "verdicts": [item["verdict"] for item in sse_results],
    }

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print("BENCH_MIXED_PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
