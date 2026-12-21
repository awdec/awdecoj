#!/usr/bin/env python3
"""V0.5 exit gate: a whole-problem rejudge must not delay new realtime submissions.

Requeues every submission of a problem as low-priority rejudge work and, while that backlog drains,
keeps submitting correct solutions as a normal user. Each realtime submission is timed from POST to
FINISHED and compared with a baseline measured on an idle queue.
"""
import argparse
import http.cookiejar
import json
import os
import pathlib
import statistics
import sys
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("OJ_BASE_URL", "http://127.0.0.1:8080").rstrip("/")
TEST_USERNAME = os.environ.get("OJ_TEST_USERNAME", "admin")
TEST_PASSWORD = os.environ.get("OJ_TEST_PASSWORD", "admin_dev_password")
FIXTURES = pathlib.Path(__file__).resolve().parent.parent / "tests" / "judge-fixtures"


def request(opener, path, *, method="GET", body=None, retry_429=True):
    for attempt in range(6):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            BASE_URL + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"} if data else {},
        )
        try:
            with opener.open(req, timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code != 429 or not retry_429 or attempt == 5:
                raise
            retry_after = int(error.headers.get("Retry-After", "1"))
            error.close()
            if retry_after > 120:
                raise RuntimeError(f"限流要求等待 {retry_after} 秒，请检查 Dev 当日提交配额") from None
            time.sleep(max(1, retry_after))
    raise RuntimeError("unreachable")


def login():
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    request(
        opener,
        "/api/v1/auth/login",
        method="POST",
        body={"username": TEST_USERNAME, "password": TEST_PASSWORD},
    )
    return opener


def submit_and_time(opener, problem_id, language, source, timeout=120):
    """Return (verdict, seconds from accepted to FINISHED) for one realtime submission."""
    created = request(opener, "/api/v1/submissions", method="POST", body={
        "problemId": problem_id, "language": language, "sourceCode": source,
    })
    accepted = time.monotonic()
    deadline = accepted + timeout
    submission = None
    while time.monotonic() < deadline:
        submission = request(opener, f"/api/v1/submissions/{created['submissionId']}")
        if submission["status"] in ("FINISHED", "CANCELLED"):
            break
        time.sleep(0.2)
    if not submission or submission["status"] != "FINISHED":
        return None, None
    return submission.get("verdict"), time.monotonic() - accepted


def missing_submissions(fetch_page, minimum):
    # 基线也是一次真实提交，整题重判会将其计入批次。
    target = minimum - 1
    finished = set()
    page = 1
    while len(finished) < target:
        data = fetch_page(page)
        finished.update(item["id"] for item in data["items"] if item["status"] == "FINISHED")
        if page >= data["totalPages"]:
            break
        page += 1
    return max(0, target - len(finished))


def prepare_dev_batch(opener, problem_id, minimum, base_url):
    if base_url != "http://127.0.0.1:8080" or problem_id != 1 or not 1 <= minimum <= 100:
        raise ValueError("仅允许在本机 Dev 为 P1001 准备最多 100 条重判数据")
    problem = request(opener, "/api/v1/problems/a-plus-b")
    if problem["id"] != problem_id or problem["code"] != "P1001":
        raise ValueError("Dev 种子题目与验收夹具不匹配")

    def fetch_page(page):
        return request(opener, "/api/v1/submissions?scope=all&problemSlug=a-plus-b"
                       f"&pageSize=50&page={page}")

    count = missing_submissions(fetch_page, minimum)
    print(f"Dev 重判准备：需补充 {count} 条真实提交，另有 1 条基线提交", flush=True)
    source = (FIXTURES / "ac.cpp").read_text()
    for index in range(1, count + 1):
        verdict, _ = submit_and_time(opener, problem_id, "cpp20", source)
        if verdict != "AC":
            raise RuntimeError(f"准备提交 {index}/{count} 结果为 {verdict}，已停止重判验收")
        if index % 10 == 0 or index == count:
            print(f"Dev 重判准备：已完成 {index}/{count}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--problem-id", type=int, default=1, help="problem whose submissions are rejudged")
    parser.add_argument("--language", default="cpp20")
    parser.add_argument("--source", default="ac.cpp", help="fixture submitted as realtime traffic")
    parser.add_argument("--interval", type=float, default=7.0, help="seconds between realtime submissions")
    parser.add_argument("--min-batch", type=int, default=100, help="batch size required for a PASS")
    parser.add_argument(
        "--latency-budget", type=float, default=None,
        help="max allowed realtime latency in seconds (default: 3 x baseline + 5)",
    )
    args = parser.parse_args()

    source = (FIXTURES / args.source).read_text()
    opener = login()

    if os.environ.get("OJ_PREPARE_REJUDGE") == "1":
        prepare_dev_batch(opener, args.problem_id, args.min_batch, BASE_URL)

    verdict, baseline = submit_and_time(opener, args.problem_id, args.language, source)
    if verdict != "AC":
        print(f"BASELINE_FAILED: idle-queue submission verdict = {verdict}", file=sys.stderr)
        return 1
    budget = args.latency_budget if args.latency_budget is not None else baseline * 3 + 5
    print(f"baseline (idle queue): {baseline:.2f}s; realtime latency budget: {budget:.2f}s")

    batch_started = time.monotonic()
    batch = request(opener, f"/api/v1/admin/problems/{args.problem_id}/rejudge", method="POST", body={})
    total = batch["totalCount"]
    print(f"rejudge batch {batch['id'][:8]}: {total} submissions queued at low priority")
    if total < args.min_batch:
        print(f"WARNING: batch has {total} submissions, fewer than --min-batch {args.min_batch}")

    latencies = []
    wrong_verdicts = []
    next_submit = time.monotonic()
    while True:
        now = time.monotonic()
        if now >= next_submit:
            verdict, latency = submit_and_time(opener, args.problem_id, args.language, source)
            if verdict != "AC":
                wrong_verdicts.append(verdict)
            else:
                latencies.append(latency)
            shown = "n/a" if latency is None else f"{latency:.2f}s"
            print(f"  realtime #{len(latencies) + len(wrong_verdicts)}: verdict={verdict} latency={shown}")
            next_submit = time.monotonic() + args.interval
        batch = request(opener, f"/api/v1/admin/rejudge-batches/{batch['id']}")
        if batch["status"] in ("FINISHED", "CANCELLED"):
            break
        time.sleep(0.5)

    elapsed = time.monotonic() - batch_started
    print(
        f"batch {batch['status']}: {batch['completedCount']}/{batch['totalCount']} in {elapsed:.1f}s "
        f"({batch['totalCount'] / elapsed:.1f} rejudge/s)"
    )
    failures = []
    if batch["status"] != "FINISHED" or batch["completedCount"] != batch["totalCount"]:
        failures.append("batch did not finish completely")
    if total < args.min_batch:
        failures.append(f"batch size {total} below the required {args.min_batch}")
    if wrong_verdicts:
        failures.append(f"{len(wrong_verdicts)} realtime submission(s) did not get AC")
    if len(latencies) < 3:
        failures.append(f"only {len(latencies)} realtime submissions measured during the batch")
    if latencies:
        worst = max(latencies)
        print(
            "realtime latency during rejudge: "
            f"n={len(latencies)} min={min(latencies):.2f}s median={statistics.median(latencies):.2f}s max={worst:.2f}s"
        )
        if worst > budget:
            failures.append(f"max realtime latency {worst:.2f}s exceeds budget {budget:.2f}s")

    if failures:
        print("REJUDGE_PRIORITY_FAILED:", failures, file=sys.stderr)
        return 1
    print("REJUDGE_PRIORITY_PASS")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, RuntimeError) as error:
        sys.exit(f"REJUDGE_PRIORITY_FAILED: {error}")
    except urllib.error.URLError as error:
        print(f"cannot reach {BASE_URL}: {error}", file=sys.stderr)
        sys.exit(1)
