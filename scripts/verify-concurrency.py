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
SOURCE = (
    pathlib.Path(__file__).resolve().parent.parent
    / "tests"
    / "judge-fixtures"
    / "ac.cpp"
).read_text()


def open_session():
    jar = http.cookiejar.CookieJar()
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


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
    with opener.open(request, timeout=30) as response:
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
