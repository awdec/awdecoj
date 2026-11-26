// k6 压测脚本：验证题库 API p95 <= 300ms 性能预算与混合语言提交吞吐。
// 运行方式：k6 run scripts/loadtest-k6.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = (__ENV.OJ_BASE_URL || "http://127.0.0.1:8080").replace(/\/$/, "");

export const options = {
  scenarios: {
    browse_problems: {
      executor: "constant-vus",
      vus: 20,
      duration: "30s",
      exec: "browseProblems",
    },
    mixed_submissions: {
      executor: "per-vu-iterations",
      vus: 5,
      iterations: 4,
      maxDuration: "60s",
      exec: "submitMixedLanguages",
    },
  },
  thresholds: {
    "http_req_duration{endpoint:problems_list}": ["p(95)<300"],
    "http_req_duration{endpoint:problem_detail}": ["p(95)<300"],
    "http_req_failed{endpoint:problems_list}": ["rate<0.01"],
  },
};

export function browseProblems() {
  const listRes = http.get(`${BASE_URL}/api/v1/problems?page=1&pageSize=6`, {
    tags: { endpoint: "problems_list" },
  });
  check(listRes, {
    "problems list 200": (r) => r.status === 200,
  });

  const detailRes = http.get(`${BASE_URL}/api/v1/problems/a-plus-b`, {
    tags: { endpoint: "problem_detail" },
  });
  check(detailRes, {
    "problem detail 200": (r) => r.status === 200,
  });

  sleep(0.2);
}

const CPP_AC = `#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<'\\n';}`;
const PY_AC = `import sys\na, b = map(int, sys.stdin.read().split())\nprint(a + b)\n`;

export function submitMixedLanguages() {
  const usePython = __ITER % 2 === 1;
  const payload = JSON.stringify({
    problemId: 1,
    language: usePython ? "python3" : "cpp20",
    sourceCode: usePython ? PY_AC : CPP_AC,
  });

  const createRes = http.post(`${BASE_URL}/api/v1/submissions`, payload, {
    headers: { "Content-Type": "application/json" },
    tags: { endpoint: "create_submission" },
  });

  check(createRes, {
    "submission accepted 202": (r) => r.status === 202,
  });
  sleep(1);
}
