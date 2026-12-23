#!/usr/bin/env python3
"""Submit C++20 and Python 3 diagnostic fixtures and assert real sandbox verdicts.

Covers IOI full-evaluation scoring and per-case results for the standard comparer on P1001 and the
float_eps comparer on a dedicated problem (slug ``verify-float-eps``), plus ICPC short-circuit checks.
"""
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
FLOAT_FIXTURES = FIXTURES / "float-eps"

# (language, [(fixture, expected verdict)], cases per test set)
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
        6,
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
        6,
    ),
]

# a / b printed with nine decimals; absEps = relEps = 1e-6.
FLOAT_SLUG = "verify-float-eps"
FLOAT_CASES = [
    {"input": "1 3\n", "output": "0.333333333\n", "isSample": True},
    {"input": "2 7\n", "output": "0.285714286\n"},
]
FLOAT_SUITES = [
    ("cpp20", [("ac.cpp", "AC"), ("wa.cpp", "WA"), ("wa_nan.cpp", "WA")], 2),
    ("python3", [("ac.py", "AC"), ("wa.py", "WA")], 2),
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
            if retry_after > 120:
                raise RuntimeError(f"HTTP 429 要求等待 {retry_after} 秒，请检查 Dev 当日提交配额") from None
            print(f"HTTP 429，{max(1, retry_after)} 秒后重试", file=sys.stderr, flush=True)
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


def wait_for_verdict(opener, submission_id, timeout=60):
    deadline = time.time() + timeout
    submission = None
    while time.time() < deadline:
        submission = request(opener, f"/api/v1/submissions/{submission_id}")
        if submission["status"] == "FINISHED":
            break
        time.sleep(0.35)
    return submission


def run_suite(failures, opener, fixtures, problem_id, language, cases, case_count):
    for name, expected in cases:
        source = (fixtures / name).read_text()
        created = request(
            opener,
            "/api/v1/submissions",
            method="POST",
            body={
                "problemId": problem_id,
                "language": language,
                "judgeMode": "ioi",
                "sourceCode": source,
            },
        )
        submission = wait_for_verdict(opener, created["submissionId"])

        verdict = submission.get("verdict") if submission else None
        print(f"[{language} ioi] {fixtures.name}/{name}: {verdict} (expected {expected})")
        if verdict != expected:
            failures.append((name, expected, verdict))
            continue

        expected_passed = case_count if expected == "AC" else 0
        if submission.get("passedCount") != expected_passed or submission.get("totalCount") != case_count:
            failures.append(
                (
                    name,
                    "result counts",
                    submission.get("passedCount"),
                    submission.get("totalCount"),
                )
            )
        score = submission.get("score")
        if expected == "AC" and score != 100:
            failures.append((name, "IOI AC score must be 100", score))
        elif expected == "CE" and score != 0:
            failures.append((name, "IOI CE score must be 0", score))
        elif expected not in ("AC", "CE") and (
            not isinstance(score, (int, float)) or score < 0 or score >= 100
        ):
            failures.append((name, "IOI partial score out of range", score))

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
            if len(test_results) != case_count:
                failures.append((name, f"expected {case_count} per-case results", len(test_results)))
            for item in test_results:
                if FORBIDDEN_TEST_KEYS.intersection(item.keys()):
                    failures.append((name, "leaked hidden IO field", list(item.keys())))


def ensure_float_problem(opener):
    """Return the id of the float_eps problem, creating and publishing it on first use."""
    try:
        return request(opener, f"/api/v1/problems/{FLOAT_SLUG}")["id"]
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise
        error.close()

    created = request(
        opener,
        "/api/v1/admin/problems",
        method="POST",
        body={
            "code": "VF001",
            "slug": FLOAT_SLUG,
            "title": "浮点除法（verify-judge 诊断题）",
            "difficulty": "easy",
            "tags": ["浮点"],
            "statementMd": "## 描述\n\n读入 $a$ 和 $b$，输出 $a / b$，保留九位小数。",
            "timeLimitMs": 1000,
            "memoryLimitMb": 256,
        },
    )
    problem_id = created["id"]
    uploaded = request(
        opener,
        f"/api/v1/admin/problems/{problem_id}/testsets",
        method="POST",
        body={
            "cases": FLOAT_CASES,
            "checkerType": "float_eps",
            "checkerConfig": {"absEps": 1e-6, "relEps": 1e-6},
        },
    )
    request(
        opener,
        f"/api/v1/admin/problems/{problem_id}/activate-testset",
        method="POST",
        body={"testsetId": uploaded["id"]},
    )
    request(
        opener,
        f"/api/v1/admin/problems/{problem_id}/publish",
        method="POST",
        body={"visibility": "PUBLIC"},
    )
    print(f"created float_eps problem {FLOAT_SLUG} (id={problem_id})")
    return problem_id


def run_icpc_suite(failures, opener):
    """ICPC 短路模式：全 AC 跑满但不记通过点数/分数/明细；首个 WA 即停且不跑后续测试点。"""
    for name, expected in (("ac.cpp", "AC"), ("wa.cpp", "WA")):
        source = (FIXTURES / name).read_text()
        created = request(
            opener,
            "/api/v1/submissions",
            method="POST",
            body={"problemId": 1, "language": "cpp20", "judgeMode": "icpc", "sourceCode": source},
        )
        submission = wait_for_verdict(opener, created["submissionId"])
        verdict = submission.get("verdict") if submission else None
        print(f"[cpp20 icpc] judge-fixtures/{name}: {verdict} (expected {expected})")
        if verdict != expected:
            failures.append(("icpc " + name, "verdict", expected, verdict))
            continue
        if submission.get("passedCount") is not None or submission.get("score") is not None:
            failures.append(("icpc " + name, "ICPC must not record passedCount/score", submission.get("passedCount"), submission.get("score")))
        if submission.get("testResults") != []:
            failures.append(("icpc " + name, "ICPC must not return testResults", len(submission.get("testResults") or [])))
        current_case = submission.get("currentCase", 0)
        total_count = submission.get("totalCount", 0)
        if expected == "AC" and current_case != total_count:
            failures.append(("icpc " + name, "ICPC AC must run all cases", current_case, total_count))
        if expected == "WA" and not (1 <= current_case < total_count):
            failures.append(("icpc " + name, "ICPC WA must stop before last case", current_case, total_count))


def main():
    failures = []
    opener = login()

    for language, cases, case_count in SUITES:
        run_suite(failures, opener, FIXTURES, 1, language, cases, case_count)

    float_problem_id = ensure_float_problem(opener)
    for language, cases, case_count in FLOAT_SUITES:
        run_suite(failures, opener, FLOAT_FIXTURES, float_problem_id, language, cases, case_count)

    run_icpc_suite(failures, opener)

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
