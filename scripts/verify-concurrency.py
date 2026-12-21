#!/usr/bin/env python3
"""Submit 10 concurrent AC submissions and assert none are lost."""
import concurrent.futures
import http.cookiejar
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("OJ_BASE_URL", "http://127.0.0.1:8080").rstrip("/")
TEST_USERNAME = os.environ.get("OJ_TEST_USERNAME", "admin")
TEST_PASSWORD = os.environ.get("OJ_TEST_PASSWORD", "admin_dev_password")
SOURCE = (
    pathlib.Path(__file__).resolve().parent.parent
    / "tests"
    / "judge-fixtures"
    / "ac.cpp"
).read_text()


def open_with_retry(opener, req):
    for attempt in range(20):
        try:
            return opener.open(req, timeout=30)
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 19:
                raise
            retry_after = int(error.headers.get("Retry-After", "1"))
            error.close()
            if retry_after > 120:
                raise RuntimeError(f"HTTP 429 要求等待 {retry_after} 秒，请检查 Dev 当日提交配额") from None
            print(f"HTTP 429，{max(1, retry_after)} 秒后重试", file=sys.stderr, flush=True)
            time.sleep(max(1, retry_after))
    raise RuntimeError("unreachable")


def open_session():
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    body = json.dumps({"username": TEST_USERNAME, "password": TEST_PASSWORD}).encode()
    req = urllib.request.Request(
        BASE_URL + "/api/v1/auth/login",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with open_with_retry(opener, req) as response:
        response.read()
    return opener


def submit_and_wait(index):
    opener = open_session()
    body = json.dumps(
        {"problemId": 1, "language": "cpp20", "sourceCode": SOURCE}
    ).encode()
    request = urllib.request.Request(
        BASE_URL + "/api/v1/submissions",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with open_with_retry(opener, request) as response:
        submission_id = json.load(response)["submissionId"]

    deadline = time.time() + 120
    while time.time() < deadline:
        with opener.open(
            BASE_URL + "/api/v1/submissions/" + submission_id, timeout=30
        ) as response:
            submission = json.load(response)
        if submission["status"] == "FINISHED":
            return index, submission_id, submission["verdict"]
        time.sleep(0.5)
    return index, submission_id, None


def main():
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        results = list(executor.map(submit_and_wait, range(10)))

    for index, submission_id, verdict in sorted(results):
        print(f"{index}: {submission_id} -> {verdict}")

    ids = {submission_id for _, submission_id, _ in results}
    verdicts = [verdict for _, _, verdict in results]
    if len(ids) != 10:
        print("FAILED: duplicate submission ids", file=sys.stderr)
        return 1
    if verdicts != ["AC"] * 10:
        print(f"FAILED: verdicts = {verdicts}", file=sys.stderr)
        return 1
    print("CONCURRENCY_PASS")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except urllib.error.URLError as error:
        print(f"cannot reach {BASE_URL}: {error}", file=sys.stderr)
        sys.exit(1)
