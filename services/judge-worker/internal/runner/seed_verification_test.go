package runner_test

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
	"github.com/awdec/modern-oj/services/judge-worker/internal/runner"
)

var referenceSolutions = map[string]struct {
	cpp20   string
	python3 string
}{
	"a-plus-b": {
		cpp20: `#include <iostream>
int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << a + b << '\n';
    return 0;
}`,
		python3: `import sys
a, b = map(int, sys.stdin.read().split())
print(a + b)
`,
	},
	"array-sum": {
		cpp20: `#include <iostream>
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    int n;
    std::cin >> n;
    long long s = 0, x;
    for (int i = 0; i < n; ++i) { std::cin >> x; s += x; }
    std::cout << s << '\n';
    return 0;
}`,
		python3: `import sys
data = sys.stdin.buffer.read().split()
print(sum(map(int, data[1:])))
`,
	},
	"gcd": {
		cpp20: `#include <iostream>
#include <numeric>
#include <cstdlib>
int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << std::gcd(std::llabs(a), std::llabs(b)) << '\n';
    return 0;
}`,
		python3: `import math, sys
a, b = map(int, sys.stdin.read().split())
print(math.gcd(abs(a), abs(b)))
`,
	},
	"palindrome": {
		cpp20: `#include <iostream>
#include <string>
#include <algorithm>
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::string s;
    std::cin >> s;
    std::string r = s;
    std::reverse(r.begin(), r.end());
    std::cout << (s == r ? "YES\n" : "NO\n");
    return 0;
}`,
		python3: `import sys
s = sys.stdin.read().strip()
print("YES" if s == s[::-1] else "NO")
`,
	},
	"range-sum": {
		cpp20: `#include <iostream>
#include <vector>
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    int n, q;
    std::cin >> n >> q;
    std::vector<long long> pref(n + 1, 0);
    for (int i = 1; i <= n; ++i) {
        long long x;
        std::cin >> x;
        pref[i] = pref[i - 1] + x;
    }
    while (q--) {
        int l, r;
        std::cin >> l >> r;
        std::cout << pref[r] - pref[l - 1] << '\n';
    }
    return 0;
}`,
		python3: `import sys
from itertools import accumulate
data = sys.stdin.buffer.read().split()
n = int(data[0])
q = int(data[1])
pref = [0] + list(accumulate(map(int, data[2:2 + n])))
it = iter(data[2 + n:])
out = [str(pref[int(r)] - pref[int(l) - 1]) for l, r in zip(it, it)]
sys.stdout.write("\n".join(out) + "\n")
`,
	},
	"sort-unique": {
		cpp20: `#include <iostream>
#include <vector>
#include <algorithm>
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    int n;
    std::cin >> n;
    std::vector<long long> a(n);
    for (int i = 0; i < n; ++i) std::cin >> a[i];
    std::sort(a.begin(), a.end());
    a.erase(std::unique(a.begin(), a.end()), a.end());
    std::cout << a.size() << '\n';
    for (size_t i = 0; i < a.size(); ++i) {
        if (i) std::cout << ' ';
        std::cout << a[i];
    }
    std::cout << '\n';
    return 0;
}`,
		python3: `import sys
data = sys.stdin.buffer.read().split()
vals = sorted(set(map(int, data[1:])))
sys.stdout.write(str(len(vals)) + "\n" + " ".join(map(str, vals)) + "\n")
`,
	},
	"lis-length": {
		cpp20: `#include <iostream>
#include <vector>
#include <algorithm>
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    int n;
    std::cin >> n;
    std::vector<long long> tails;
    for (int i = 0; i < n; ++i) {
        long long x;
        std::cin >> x;
        auto it = std::lower_bound(tails.begin(), tails.end(), x);
        if (it == tails.end()) tails.push_back(x);
        else *it = x;
    }
    std::cout << tails.size() << '\n';
    return 0;
}`,
		python3: `import sys
from bisect import bisect_left
data = list(map(int, sys.stdin.buffer.read().split()))
tails = []
for x in data[1:]:
    idx = bisect_left(tails, x)
    if idx == len(tails):
        tails.append(x)
    else:
        tails[idx] = x
print(len(tails))
`,
	},
	"grid-shortest-path": {
		cpp20: `#include <iostream>
#include <vector>
#include <string>
#include <queue>
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    int n, m;
    std::cin >> n >> m;
    std::vector<std::string> g(n);
    for (int i = 0; i < n; ++i) std::cin >> g[i];
    if (n == 1 && m == 1) { std::cout << 0 << '\n'; return 0; }
    std::vector<int> dist(n * m, -1);
    std::queue<int> q;
    dist[0] = 0;
    q.push(0);
    const int dr[4] = {-1, 1, 0, 0}, dc[4] = {0, 0, -1, 1};
    while (!q.empty()) {
        int u = q.front(); q.pop();
        int r = u / m, c = u % m;
        for (int k = 0; k < 4; ++k) {
            int nr = r + dr[k], nc = c + dc[k];
            if (nr >= 0 && nr < n && nc >= 0 && nc < m && g[nr][nc] == '.' && dist[nr * m + nc] == -1) {
                dist[nr * m + nc] = dist[u] + 1;
                if (nr == n - 1 && nc == m - 1) {
                    std::cout << dist[nr * m + nc] << '\n';
                    return 0;
                }
                q.push(nr * m + nc);
            }
        }
    }
    std::cout << -1 << '\n';
    return 0;
}`,
		python3: `import sys
from collections import deque
parts = sys.stdin.read().split()
n, m = int(parts[0]), int(parts[1])
grid = [bytearray(row, "ascii") for row in parts[2:]]
if n == 1 and m == 1:
    print(0)
    sys.exit(0)
grid[0][0] = 35
q = deque([(0, 0, 0)])
while q:
    r, c, d = q.popleft()
    nd = d + 1
    if r > 0 and grid[r - 1][c] == 46:
        if r - 1 == n - 1 and c == m - 1:
            print(nd)
            sys.exit(0)
        grid[r - 1][c] = 35
        q.append((r - 1, c, nd))
    if r + 1 < n and grid[r + 1][c] == 46:
        if r + 1 == n - 1 and c == m - 1:
            print(nd)
            sys.exit(0)
        grid[r + 1][c] = 35
        q.append((r + 1, c, nd))
    if c > 0 and grid[r][c - 1] == 46:
        if r == n - 1 and c - 1 == m - 1:
            print(nd)
            sys.exit(0)
        grid[r][c - 1] = 35
        q.append((r, c - 1, nd))
    if c + 1 < m and grid[r][c + 1] == 46:
        if r == n - 1 and c + 1 == m - 1:
            print(nd)
            sys.exit(0)
        grid[r][c + 1] = 35
        q.append((r, c + 1, nd))
print(-1)
`,
	},
}

func TestAllSeedProblemsPassCpp20AndPython3InGoJudge(t *testing.T) {
	dbURL := os.Getenv("TEST_DATABASE_URL")
	judgeURL := os.Getenv("TEST_JUDGE_URL")
	if dbURL == "" || judgeURL == "" {
		t.Skip("set TEST_DATABASE_URL and TEST_JUDGE_URL to run full 8-problem C++20/Python3 sandbox verification")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		t.Fatalf("connect database: %v", err)
	}
	defer pool.Close()

	client := judge.New(judgeURL, os.Getenv("JUDGE_TOKEN"))

	rows, err := pool.Query(ctx, `
		SELECT id, slug, time_limit_ms, memory_limit_mb
		FROM problems
		WHERE published = TRUE
		ORDER BY id
	`)
	if err != nil {
		t.Fatalf("query problems: %v", err)
	}
	type probRow struct {
		id     int64
		slug   string
		timeMs int32
		memMb  int32
	}
	var problems []probRow
	for rows.Next() {
		var p probRow
		if err := rows.Scan(&p.id, &p.slug, &p.timeMs, &p.memMb); err != nil {
			t.Fatalf("scan problem: %v", err)
		}
		problems = append(problems, p)
	}
	rows.Close()

	if len(problems) < 8 {
		t.Fatalf("published problems = %d, want at least 8", len(problems))
	}

	for _, prob := range problems {
		ref, ok := referenceSolutions[prob.slug]
		if !ok {
			t.Fatalf("missing reference solution for problem %s", prob.slug)
		}

		tcRows, err := pool.Query(ctx, `
			SELECT ordinal, is_sample, input_text, expected_output_text
			FROM test_cases
			WHERE problem_id = $1
			ORDER BY ordinal
		`, prob.id)
		if err != nil {
			t.Fatalf("query test cases for %s: %v", prob.slug, err)
		}
		var cases []runner.TestCase
		for tcRows.Next() {
			var tc runner.TestCase
			if err := tcRows.Scan(&tc.Ordinal, &tc.IsSample, &tc.Input, &tc.Output); err != nil {
				t.Fatalf("scan test case: %v", err)
			}
			cases = append(cases, tc)
		}
		tcRows.Close()

		for _, langEntry := range []struct {
			lang   string
			source string
		}{
			{runner.LanguageCpp20, ref.cpp20},
			{runner.LanguagePython3, ref.python3},
		} {
			t.Run(prob.slug+"/"+langEntry.lang, func(t *testing.T) {
				outcome, err := runner.RunSubmission(ctx, client, runner.RunParams{
					Language:      langEntry.lang,
					SourceCode:    langEntry.source,
					TestCases:     cases,
					TimeLimitMs:   prob.timeMs,
					MemoryLimitMb: prob.memMb,
				})
				if err != nil {
					t.Fatalf("run %s/%s: %v", prob.slug, langEntry.lang, err)
				}
				if outcome.Verdict != runner.VerdictAC || outcome.PassedCount != outcome.TotalCount {
					t.Fatalf(
						"%s/%s verdict = %s (%d/%d), compileLog=%v",
						prob.slug,
						langEntry.lang,
						outcome.Verdict,
						outcome.PassedCount,
						outcome.TotalCount,
						outcome.CompileLog,
					)
				}
			})
		}
	}
}
