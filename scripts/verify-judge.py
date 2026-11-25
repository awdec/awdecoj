#!/usr/bin/env python3
"""Submit the diagnostic fixtures and assert the real verdicts."""
import http.cookiejar
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("OJ_BASE_URL", "http://127.0.0.1:8080").rstrip("/")
FIXTURES = pathlib.Path(__file__).resolve().parent.parent / "tests" / "judge-fixtures"
EXPECTED = {
    "ac.cpp": "AC",
    "wa.cpp": "WA",
    "ce.cpp": "CE",
    "tle.cpp": "TLE",
    "mle.cpp": "MLE",
    "re.cpp": "RE",
}


def request(opener, path, *, method="GET", body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE_URL + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data else {},
    )
    with opener.open(req, timeout=30) as response:
        return json.load(response)


def main():
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    failures = []

    for name, expected in EXPECTED.items():
        source = (FIXTURES / name).read_text()
        created = request(
            opener,
            "/api/v1/submissions",
            method="POST",
            body={"problemId": 1, "language": "cpp20", "sourceCode": source},
        )
        submission_id = created["submissionId"]
        deadline = time.time() + 60
        submission = None
        while time.time() < deadline:
            submission = request(opener, f"/api/v1/submissions/{submission_id}")
            if submission["status"] == "FINISHED":
                break
            time.sleep(0.5)
        verdict = submission.get("verdict") if submission else None
        print(f"{name}: {verdict} (expected {expected})")
        if verdict != expected:
            failures.append((name, expected, verdict))

    if failures:
        print("FAILED:", failures, file=sys.stderr)
        return 1
    print("ALL_VERDICTS_PASS")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except urllib.error.URLError as error:
        print(f"cannot reach {BASE_URL}: {error}", file=sys.stderr)
        sys.exit(1)
