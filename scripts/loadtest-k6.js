// k6 混合压测脚本：覆盖登录鉴权、题库浏览、判题吞吐统计、提交创建与 SSE 事件流。
// 运行方式：k6 run scripts/loadtest-k6.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = (__ENV.OJ_BASE_URL || "http://127.0.0.1:8080").replace(
  /\/$/,
  "",
);
const USERNAME = __ENV.OJ_TEST_USERNAME || "admin";
const PASSWORD = __ENV.OJ_TEST_PASSWORD || "admin_dev_password";

export const options = {
  scenarios: {
    browse_problems: {
      executor: "constant-vus",
      vus: 15,
      duration: "20s",
      exec: "browseProblems",
    },
    mixed_submissions_and_sse: {
      executor: "per-vu-iterations",
      vus: 2,
      iterations: 4,
      maxDuration: "60s",
      exec: "submitAndStream",
    },
  },
  thresholds: {
    "http_req_duration{endpoint:problems_list}": ["p(95)<300"],
    "http_req_duration{endpoint:problem_detail}": ["p(95)<300"],
    "http_req_duration{endpoint:judge_activity}": ["p(95)<300"],
    "http_req_failed{endpoint:problems_list}": ["rate<0.01"],
    "http_req_failed{endpoint:problem_detail}": ["rate<0.01"],
  },
};

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ username: USERNAME, password: PASSWORD }),
    { headers: { "Content-Type": "application/json" } },
  );
  check(loginRes, {
    "setup login 200": (r) => r.status === 200,
  });
  const pairs = [];
  for (const [name, list] of Object.entries(loginRes.cookies || {})) {
    if (Array.isArray(list) && list.length > 0 && list[0].value) {
      pairs.push(`${name}=${list[0].value}`);
    }
  }
  if (pairs.length === 0) {
    throw new Error(`missing auth cookies from login (${loginRes.status})`);
  }
  return { cookieHeader: pairs.join("; ") };
}

export function browseProblems(data) {
  const headers = { Cookie: data.cookieHeader };

  const listRes = http.get(`${BASE_URL}/api/v1/problems?page=1&pageSize=6`, {
    headers,
    tags: { endpoint: "problems_list" },
  });
  check(listRes, {
    "problems list 200": (r) => r.status === 200,
  });

  const detailRes = http.get(`${BASE_URL}/api/v1/problems/a-plus-b`, {
    headers,
    tags: { endpoint: "problem_detail" },
  });
  check(detailRes, {
    "problem detail 200": (r) => r.status === 200,
  });

  const statsRes = http.get(`${BASE_URL}/api/v1/stats/judge-activity`, {
    headers,
    tags: { endpoint: "judge_activity" },
  });
  check(statsRes, {
    "judge activity 200": (r) => r.status === 200,
  });

  sleep(0.2);
}

const CPP_AC = `#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<'\\n';}`;
const PY_AC = `import sys\na, b = map(int, sys.stdin.read().split())\nprint(a + b)\n`;

export function submitAndStream(data) {
  const usePython = __ITER % 2 === 1;
  const payload = JSON.stringify({
    problemId: 1,
    language: usePython ? "python3" : "cpp20",
    sourceCode: usePython ? PY_AC : CPP_AC,
  });

  const createRes = http.post(`${BASE_URL}/api/v1/submissions`, payload, {
    headers: {
      "Content-Type": "application/json",
      Cookie: data.cookieHeader,
    },
    tags: { endpoint: "create_submission" },
  });

  check(createRes, {
    "submission accepted 202": (r) => r.status === 202,
  });

  if (createRes.status === 202) {
    const body = createRes.json();
    const id = body?.submissionId || body?.id;
    if (id) {
      const sseRes = http.get(`${BASE_URL}/api/v1/submissions/${id}/events`, {
        headers: {
          Cookie: data.cookieHeader,
          Accept: "text/event-stream",
        },
        timeout: "25s",
        tags: { endpoint: "submission_sse" },
      });
      check(sseRes, {
        "sse stream 200": (r) => r.status === 200,
        "sse reached finished": (r) =>
          typeof r.body === "string" && r.body.includes("FINISHED"),
      });
    }
  }
  sleep(0.5);
}
