#!/usr/bin/env python3
"""Submit C++20 and Python 3 diagnostic fixtures and assert real sandbox verdicts."""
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
FIXTURES = pathlib.Path(__file__).resolve().parent.parent / "tests" / "judge-fixtures"

SUITES = [
    (
        "cpp20",
        [
            ("ac.cpp", "AC"),
            ("wa.cpp", "WA"),
            ("ce.cpp", "CE"),
            ("tle.cpp", "TLE"),
            ("mle.cpp", "MLE"),
            ("re.cpp", "RE"),
            ("ole.cpp", "OLE"),
            ("large-binary.cpp", "AC"),
            ("nul-output.cpp", "WA"),
        ],
    ),
    (
        "python3",
        [
            ("ac.py", "AC"),
            ("wa.py", "WA"),
            ("ce.py", "CE"),
            ("tle.py", "TLE"),
            ("mle.py", "MLE"),
            ("re.py", "RE"),
            ("ole.py", "OLE"),
        ],
    ),
]

FORBIDDEN_TEST_KEYS = {"input", "output", "inputText", "expectedOutput", "actualOutput"}


def open_with_retry(opener, req):
    for attempt in range(4):
        try:
            return opener.open(req, timeout=30)
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 3:
                raise
            retry_after = int(error.headers.get("Retry-After", "1"))
            error.close()
            time.sleep(max(1, retry_after))
    raise RuntimeError("unreachable")


def request(opener, path, *, method="GET", body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE_URL + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data else {},
    )
    with open_with_retry(opener, req) as response:
        return json.load(response)


def main():
    failures = []

    for language, cases in SUITES:
        jar = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        request(
            opener,
            "/api/v1/auth/login",
            method="POST",
            body={"username": TEST_USERNAME, "password": TEST_PASSWORD},
        )

        for name, expected in cases:
            source = (FIXTURES / name).read_text()
            created = request(
                opener,
                "/api/v1/submissions",
                method="POST",
                body={"problemId": 1, "language": language, "sourceCode": source},
            )
            submission_id = created["submissionId"]
            deadline = time.time() + 60
            submission = None
            while time.time() < deadline:
                submission = request(opener, f"/api/v1/submissions/{submission_id}")
                if submission["status"] == "FINISHED":
                    break
                time.sleep(0.35)

            verdict = submission.get("verdict") if submission else None
            print(f"[{language}] {name}: {verdict} (expected {expected})")
            if verdict != expected:
                failures.append((name, expected, verdict))
                continue

            expected_passed = 6 if expected == "AC" else 0
            if submission.get("passedCount") != expected_passed or submission.get("totalCount") != 6:
                failures.append(
                    (name, "result counts", submission.get("passedCount"), submission.get("totalCount"))
                )

            test_results = submission.get("testResults")
            if not isinstance(test_results, list):
                failures.append((name, "missing testResults list"))
            elif expected == "CE":
                if len(test_results) != 0:
                    failures.append((name, "CE must have 0 testResults", len(test_results)))
                compile_log = submission.get("compileLog") or ""
                has_diag = ("error:" in compile_log) or ("SyntaxError" in compile_log)
                if not has_diag or len(compile_log.encode()) > 16 * 1024:
                    failures.append((name, "bounded compiler/syntax log", len(compile_log.encode())))
            else:
                if len(test_results) != 6:
                    failures.append((name, "expected 6 per-case results", len(test_results)))
                for item in test_results:
                    if FORBIDDEN_TEST_KEYS.intersection(item.keys()):
                        failures.append((name, "leaked hidden IO field", list(item.keys())))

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
