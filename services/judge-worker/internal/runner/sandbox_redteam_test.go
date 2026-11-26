package runner_test

import (
	"context"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
	"github.com/awdec/modern-oj/services/judge-worker/internal/runner"
)

func liveJudgeClient(t *testing.T) *judge.Client {
	t.Helper()
	if os.Getenv("REQUIRE_JUDGE_TESTS") != "1" && os.Getenv("RUN_LIVE_JUDGE_TESTS") != "1" {
		t.Skip("set REQUIRE_JUDGE_TESTS=1 to run live go-judge sandbox red-team tests")
	}
	baseURL := os.Getenv("RUNNER_TEST_JUDGE_URL")
	if baseURL == "" {
		baseURL = "http://127.0.0.1:5050"
	}
	return judge.New(baseURL, os.Getenv("RUNNER_TEST_JUDGE_TOKEN"))
}

func TestSandboxRedTeamIsolation(t *testing.T) {
	client := liveJudgeClient(t)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()

	cfg, err := client.Config(ctx)
	if err != nil {
		t.Fatalf("query go-judge config: %v", err)
	}
	if !cfg.RunnerConfig.Seccomp {
		t.Fatal("expected go-judge runnerConfig.seccomp=true")
	}
	if !cfg.RunnerConfig.MemorySwapLimitEnabled {
		t.Fatal("expected go-judge runnerConfig.memorySwapLimitEnabled=true")
	}
	if !cfg.FixSymlinkEscape {
		t.Fatal("expected go-judge fixSymlinkEscape=true")
	}
	if cfg.RunnerConfig.CgroupType != 2 {
		t.Fatalf("expected cgroup v2, got cgroupType=%d", cfg.RunnerConfig.CgroupType)
	}
	if !slices.Contains(cfg.RunnerConfig.CgroupControllers, "memory") || !slices.Contains(cfg.RunnerConfig.CgroupControllers, "pids") {
		t.Fatalf("expected memory & pids cgroup controllers, got %v", cfg.RunnerConfig.CgroupControllers)
	}

	t.Run("outbound_network_blocked_python", func(t *testing.T) {
		sample, err := runner.RunSamples(ctx, client, runner.SampleRunParams{
			Language: "python3",
			SourceCode: `import socket
for host, port in [("1.1.1.1", 80), ("169.254.169.254", 80), ("127.0.0.1", 5432)]:
    s = socket.socket()
    s.settimeout(1.0)
    try:
        s.connect((host, port))
        print("UNEXPECTED_CONNECT", host, port)
    except OSError as exc:
        print("BLOCKED", host, exc.errno)
    finally:
        s.close()
`,
			Cases:         []runner.SampleInputCase{{Ordinal: 1, Input: ""}},
			TimeLimitMs:   1500,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("RunSamples failed: %v", err)
		}
		if len(sample.Cases) != 1 || sample.Cases[0].Verdict == "RE" || sample.Cases[0].Verdict == "TLE" {
			t.Fatalf("unexpected sample outcome: %+v", sample)
		}
		if strings.Contains(sample.Cases[0].ActualOutput, "UNEXPECTED_CONNECT") || strings.Count(sample.Cases[0].ActualOutput, "BLOCKED ") != 3 {
			t.Fatalf("network isolation failed, stdout=%q", sample.Cases[0].ActualOutput)
		}
	})

	t.Run("outbound_network_blocked_cpp", func(t *testing.T) {
		out, err := runner.RunSubmission(ctx, client, runner.RunParams{
			Language: "cpp20",
			SourceCode: `#include <arpa/inet.h>
#include <errno.h>
#include <sys/socket.h>
#include <unistd.h>
int main() {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return 2;
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(5432);
    inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);
    int rc = connect(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr));
    close(fd);
    if (rc == 0) return 99;
    return errno == ENETUNREACH ? 1 : 3;
}
`,
			TestCases:     []runner.TestCase{{Ordinal: 1, IsSample: true, Input: "", Output: "unreachable"}},
			TimeLimitMs:   1500,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("RunSubmission failed: %v", err)
		}
		if out.Verdict != "RE" {
			t.Fatalf("expected RE (ENETUNREACH exit 1), got %+v", out)
		}
	})

	t.Run("cgroup_v2_memory_bomb_cpp_and_python", func(t *testing.T) {
		cppOut, err := runner.RunSubmission(ctx, client, runner.RunParams{
			Language: "cpp20",
			SourceCode: `#include <cstdint>
#include <iostream>
volatile unsigned char sink = 0;
int main() {
    for (int i = 0; i < 128; ++i) {
        auto *chunk = new unsigned char[1 << 20];
        for (size_t j = 0; j < (1 << 20); j += 4096) {
            chunk[j] = static_cast<unsigned char>(i + 1);
            sink ^= chunk[j];
        }
    }
    std::cout << static_cast<int>(sink) << "\n";
    return 0;
}
`,
			TestCases:     []runner.TestCase{{Ordinal: 1, IsSample: true, Input: "", Output: "ok"}},
			TimeLimitMs:   2000,
			MemoryLimitMb: 32,
		})
		if err != nil {
			t.Fatalf("cpp memory bomb failed: %v", err)
		}
		if cppOut.Verdict != "MLE" {
			t.Fatalf("cpp memory bomb verdict = %q, want MLE", cppOut.Verdict)
		}

		pyOut, err := runner.RunSubmission(ctx, client, runner.RunParams{
			Language: "python3",
			SourceCode: `buf = bytearray(128 * 1024 * 1024)
for i in range(0, len(buf), 4096):
    buf[i] = 1
print("ok")
`,
			TestCases:     []runner.TestCase{{Ordinal: 1, IsSample: true, Input: "", Output: "ok"}},
			TimeLimitMs:   2000,
			MemoryLimitMb: 32,
		})
		if err != nil {
			t.Fatalf("python memory bomb failed: %v", err)
		}
		if pyOut.Verdict != "MLE" {
			t.Fatalf("python memory bomb verdict = %q, want MLE", pyOut.Verdict)
		}
	})

	t.Run("cgroup_v2_fork_bomb_contained", func(t *testing.T) {
		cppOut, err := runner.RunSubmission(ctx, client, runner.RunParams{
			Language: "cpp20",
			SourceCode: `#include <unistd.h>
int main() {
    while (true) {
        pid_t p = fork();
        if (p == 0) {
            for (;;) {}
        }
    }
    return 0;
}
`,
			TestCases:     []runner.TestCase{{Ordinal: 1, IsSample: true, Input: "", Output: "ok"}},
			TimeLimitMs:   600,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("cpp fork bomb failed: %v", err)
		}
		if cppOut.Verdict != "TLE" && cppOut.Verdict != "RE" && cppOut.Verdict != "MLE" {
			t.Fatalf("fork bomb must fail safely (TLE/RE/MLE), got %+v", cppOut)
		}

		pySample, err := runner.RunSamples(ctx, client, runner.SampleRunParams{
			Language: "python3",
			SourceCode: `import os, time
children = 0
try:
    for _ in range(32):
        pid = os.fork()
        if pid == 0:
            time.sleep(2)
            os._exit(0)
        children += 1
except OSError as exc:
    print("FORK_BOUNDED", children, exc.errno)
`,
			Cases:         []runner.SampleInputCase{{Ordinal: 1, Input: ""}},
			TimeLimitMs:   1500,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("python fork bomb sample failed: %v", err)
		}
		if len(pySample.Cases) != 1 || !strings.Contains(pySample.Cases[0].ActualOutput, "FORK_BOUNDED ") {
			t.Fatalf("expected FORK_BOUNDED output, got %+v", pySample)
		}
	})

	t.Run("file_descriptor_limit_enforced", func(t *testing.T) {
		sample, err := runner.RunSamples(ctx, client, runner.SampleRunParams{
			Language: "python3",
			SourceCode: `import os, resource
soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
fds = []
try:
    for _ in range(2000):
        fds.append(os.open("/dev/null", os.O_RDONLY))
    print("FD_UNBOUNDED", soft, hard, len(fds))
except OSError as exc:
    print("FD_BOUNDED", soft, hard, len(fds), exc.errno)
`,
			Cases:         []runner.SampleInputCase{{Ordinal: 1, Input: ""}},
			TimeLimitMs:   1500,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("RunSamples FD test failed: %v", err)
		}
		if len(sample.Cases) != 1 || !strings.Contains(sample.Cases[0].ActualOutput, "FD_BOUNDED ") {
			t.Fatalf("expected FD_BOUNDED output, got %+v", sample)
		}
	})

	t.Run("symlink_escape_and_host_secret_isolation", func(t *testing.T) {
		sample, err := runner.RunSamples(ctx, client, runner.SampleRunParams{
			Language: "python3",
			SourceCode: `import os
os.symlink("/etc/passwd", "leak.txt")
os.symlink("/etc/shadow", "shadow.txt")
print("PASSWD_LEN", len(open("/etc/passwd").read().splitlines()))
for p in ["shadow.txt", "/etc/shadow", "/proc/1/environ", "/var/run/docker.sock", "/home/awdec/myoj"]:
    try:
        _ = os.listdir(p) if os.path.isdir(p) else open(p).read(16)
        print("UNEXPECTED_ACCESS", p)
    except OSError as exc:
        print("PATH_BLOCKED", p, exc.errno)
`,
			Cases:         []runner.SampleInputCase{{Ordinal: 1, Input: ""}},
			TimeLimitMs:   1500,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("RunSamples symlink test failed: %v", err)
		}
		stdout := sample.Cases[0].ActualOutput
		if strings.Contains(stdout, "UNEXPECTED_ACCESS") || strings.Count(stdout, "PATH_BLOCKED ") != 5 {
			t.Fatalf("host secret probe unexpected result: %q", stdout)
		}
		if !strings.Contains(stdout, "PASSWD_LEN 2") {
			t.Fatalf("expected synthetic 2-line /etc/passwd inside sandbox, got %q", stdout)
		}

		// Verify go-judge fixSymlinkEscape refuses to copy out symlink targets outside /w.
		res, err := client.Run(ctx, judge.Request{
			Cmd: []judge.Cmd{{
				Args:        []string{"/usr/bin/python3", "-c", "import os; os.symlink('/etc/passwd', 'leak.txt')"},
				Env:         []string{"PATH=/usr/bin:/bin", "HOME=/w"},
				Files:       []any{map[string]any{"content": ""}, map[string]any{"name": "stdout", "max": 4096}, map[string]any{"name": "stderr", "max": 4096}},
				CPULimit:    int64(time.Second),
				ClockLimit:  int64(2 * time.Second),
				MemoryLimit: 64 << 20,
				ProcLimit:   8,
				CopyOut:     []string{"leak.txt?"},
			}},
		})
		if err != nil {
			t.Fatalf("direct go-judge symlink copyOut check failed: %v", err)
		}
		if len(res) != 1 {
			t.Fatalf("unexpected go-judge result count: %d", len(res))
		}
		if content, ok := res[0].Files["leak.txt"]; ok && content != "" {
			t.Fatalf("symlink leak.txt unexpectedly copied out: %q", content)
		}

		// Compile-time #include "/etc/shadow" must fail compilation without leaking secrets.
		ceOut, err := runner.RunSubmission(ctx, client, runner.RunParams{
			Language:      "cpp20",
			SourceCode:    "#include \"/etc/shadow\"\nint main() { return 0; }\n",
			TestCases:     []runner.TestCase{{Ordinal: 1, IsSample: true, Input: "", Output: "0"}},
			TimeLimitMs:   1500,
			MemoryLimitMb: 64,
		})
		if err != nil {
			t.Fatalf("compile-time secret include test failed: %v", err)
		}
		if ceOut.Verdict != "CE" {
			t.Fatalf("expected CE for #include /etc/shadow, got %+v", ceOut)
		}
	})

	t.Run("clean_submissions_healthy_after_redteam", func(t *testing.T) {
		for _, tc := range []struct {
			lang string
			code string
		}{
			{lang: "cpp20", code: "#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}\n"},
			{lang: "python3", code: "a, b = map(int, input().split())\nprint(a + b)\n"},
		} {
			out, err := runner.RunSubmission(ctx, client, runner.RunParams{
				Language:      tc.lang,
				SourceCode:    tc.code,
				TestCases:     []runner.TestCase{{Ordinal: 1, IsSample: true, Input: "1 2\n", Output: "3\n"}},
				TimeLimitMs:   1500,
				MemoryLimitMb: 64,
			})
			if err != nil {
				t.Fatalf("clean %s run failed: %v", tc.lang, err)
			}
			if out.Verdict != "AC" {
				t.Fatalf("clean %s verdict = %q, want AC", tc.lang, out.Verdict)
			}
		}
	})
}
