package runner

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
)

type fakeClient struct {
	responses [][]judge.Result
	requests  []judge.Request
	err       error
	deleteErr error
	deleted   []string
}

func (f *fakeClient) Run(_ context.Context, request judge.Request) ([]judge.Result, error) {
	f.requests = append(f.requests, request)
	if f.err != nil {
		return nil, f.err
	}
	if len(f.responses) == 0 {
		return nil, errors.New("unexpected run")
	}
	response := f.responses[0]
	f.responses = f.responses[1:]
	return response, nil
}

func (f *fakeClient) DeleteFile(_ context.Context, fileID string) error {
	f.deleted = append(f.deleted, fileID)
	return f.deleteErr
}

func compileAccepted() []judge.Result {
	return []judge.Result{{
		Status:     judge.StatusAccepted,
		ExitStatus: 0,
		FileIDs:    map[string]string{"a": "exe-1"},
		Files:      map[string]string{"stdout": "", "stderr": ""},
	}}
}

func compilePythonAccepted() []judge.Result {
	return []judge.Result{{
		Status:     judge.StatusAccepted,
		ExitStatus: 0,
		FileIDs:    map[string]string{"main.pyc": "pyc-1"},
		Files:      map[string]string{"stdout": "", "stderr": ""},
	}}
}

func runAccepted(output string) []judge.Result {
	return []judge.Result{{
		Status:     judge.StatusAccepted,
		ExitStatus: 0,
		Time:       2_000_000,
		Memory:     1024 * 1024,
		Files:      map[string]string{"stdout": output, "stderr": ""},
	}}
}

func TestCompileRequestAllowsExecutableLargerThanLogLimit(t *testing.T) {
	const executableSize = 275208

	sourceCode := "int main() { return 0; }\n"
	sourceCode += strings.Repeat(" ", (17<<10)-len(sourceCode))
	request := compileRequest(sourceCode)
	cmd := request.Cmd[0]
	if cmd.CopyOutMax < executableSize {
		t.Errorf("compile CopyOutMax = %d, want at least %d for a large valid executable", cmd.CopyOutMax, executableSize)
	}
	if cmd.CopyOutMax == compileOutputMax {
		t.Errorf("compile CopyOutMax must not reuse the %d-byte compiler log limit", compileOutputMax)
	}

	collectors := 0
	for _, file := range cmd.Files {
		collector, ok := file.(judge.Collector)
		if !ok {
			continue
		}
		collectors++
		if collector.Max != compileOutputMax {
			t.Errorf("%s collector max = %d, want %d", collector.Name, collector.Max, compileOutputMax)
		}
	}
	if collectors != 2 {
		t.Fatalf("compiler collector count = %d, want 2", collectors)
	}
}

func TestRunACIgnoresWhitespaceAndRecordsTestResults(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("3\n"),
		runAccepted("  6  \n"),
	}}

	outcome, err := Run(
		context.Background(),
		client,
		"int main(){}",
		[]TestCase{
			{Ordinal: 1, IsSample: true, Input: "1 2\n", Output: "3\n"},
			{Ordinal: 2, IsSample: false, Input: "3 3\n", Output: "6\n"},
		},
		1000,
		256,
	)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if outcome.Verdict != VerdictAC || outcome.PassedCount != 2 || outcome.TotalCount != 2 {
		t.Errorf("outcome = %+v", outcome)
	}
	if len(outcome.TestResults) != 2 || !outcome.TestResults[0].IsSample || outcome.TestResults[1].IsSample {
		t.Errorf("test results = %+v", outcome.TestResults)
	}
	if outcome.TimeMs == nil || *outcome.TimeMs != 2 {
		t.Errorf("time = %v", outcome.TimeMs)
	}
	if outcome.MemoryKb == nil || *outcome.MemoryKb != 1024 {
		t.Errorf("memory = %v", outcome.MemoryKb)
	}
	if len(client.deleted) != 1 || client.deleted[0] != "exe-1" {
		t.Errorf("deleted = %v", client.deleted)
	}
	if len(client.requests) != 3 {
		t.Errorf("requests = %d, want 3", len(client.requests))
	}
}

func TestRunAllTestCasesCountsPartialPassOnWA(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("999\n"),
		runAccepted("6\n"),
	}}

	var stages []int32
	outcome, err := RunSubmission(context.Background(), client, RunParams{
		Language:   LanguageCpp20,
		SourceCode: "int main(){}",
		TestCases: []TestCase{
			{Ordinal: 1, IsSample: true, Input: "1 2\n", Output: "3\n"},
			{Ordinal: 2, IsSample: false, Input: "3 3\n", Output: "6\n"},
		},
		TimeLimitMs:   1000,
		MemoryLimitMb: 256,
		OnStage: func(_ string, currentCase int32) {
			stages = append(stages, currentCase)
		},
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if outcome.Verdict != VerdictWA || outcome.PassedCount != 1 || outcome.TotalCount != 2 {
		t.Errorf("outcome = %+v, want WA with 1/2 passed", outcome)
	}
	if len(outcome.TestResults) != 2 ||
		outcome.TestResults[0].Verdict != VerdictWA ||
		outcome.TestResults[1].Verdict != VerdictAC {
		t.Errorf("testResults = %+v", outcome.TestResults)
	}
	if len(stages) != 3 || stages[0] != 0 || stages[1] != 1 || stages[2] != 2 {
		t.Errorf("stage progression = %v, want [0 1 2]", stages)
	}
}

func TestRunPython3ACAndSyntaxCE(t *testing.T) {
	t.Run("python3 AC", func(t *testing.T) {
		client := &fakeClient{responses: [][]judge.Result{
			compilePythonAccepted(),
			runAccepted("3\n"),
		}}

		outcome, err := RunSubmission(context.Background(), client, RunParams{
			Language:      LanguagePython3,
			SourceCode:    "a, b = map(int, input().split())\nprint(a + b)\n",
			TestCases:     []TestCase{{Ordinal: 1, IsSample: true, Input: "1 2\n", Output: "3\n"}},
			TimeLimitMs:   1000,
			MemoryLimitMb: 256,
		})
		if err != nil {
			t.Fatalf("run python3: %v", err)
		}
		if outcome.Verdict != VerdictAC || outcome.PassedCount != 1 {
			t.Errorf("outcome = %+v", outcome)
		}
		if len(client.deleted) != 1 || client.deleted[0] != "pyc-1" {
			t.Errorf("deleted = %v, want [pyc-1]", client.deleted)
		}
	})

	t.Run("python3 syntax error is CE", func(t *testing.T) {
		client := &fakeClient{responses: [][]judge.Result{[]judge.Result{{
			Status:     judge.StatusNonzeroExitStatus,
			ExitStatus: 1,
			Files:      map[string]string{"stderr": "  File \"main.py\", line 1\n    def broken(\nSyntaxError: '(' was never closed\n"},
		}}}}

		outcome, err := RunSubmission(context.Background(), client, RunParams{
			Language:      LanguagePython3,
			SourceCode:    "def broken(\n",
			TestCases:     []TestCase{{Ordinal: 1, Input: "", Output: ""}},
			TimeLimitMs:   1000,
			MemoryLimitMb: 256,
		})
		if err != nil {
			t.Fatalf("run python3 CE: %v", err)
		}
		if outcome.Verdict != VerdictCE {
			t.Fatalf("verdict = %q, want CE", outcome.Verdict)
		}
		if outcome.CompileLog == nil || !strings.Contains(*outcome.CompileLog, "SyntaxError") {
			t.Errorf("compileLog = %v", outcome.CompileLog)
		}
	})
}

func TestRunStatusVerdicts(t *testing.T) {
	cases := []struct {
		status  string
		verdict string
	}{
		{judge.StatusTimeLimitExceeded, VerdictTLE},
		{judge.StatusMemoryLimitExceeded, VerdictMLE},
		{judge.StatusNonzeroExitStatus, VerdictRE},
		{judge.StatusSignalled, VerdictRE},
		{judge.StatusDangerousSyscall, VerdictRE},
		{judge.StatusOutputLimitExceeded, VerdictOLE},
	}

	for _, testCase := range cases {
		t.Run(testCase.status, func(t *testing.T) {
			client := &fakeClient{responses: [][]judge.Result{
				compileAccepted(),
				[]judge.Result{{Status: testCase.status, ExitStatus: 1}},
			}}
			outcome, err := Run(context.Background(), client, "int main(){}", []TestCase{
				{Ordinal: 1, Input: "", Output: ""},
			}, 1000, 256)
			if err != nil {
				t.Fatalf("run: %v", err)
			}
			if outcome.Verdict != testCase.verdict {
				t.Errorf("verdict = %q, want %q", outcome.Verdict, testCase.verdict)
			}
		})
	}
}

func TestRunCE(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{[]judge.Result{{
		Status:     judge.StatusNonzeroExitStatus,
		ExitStatus: 1,
		Files:      map[string]string{"stderr": "error: expected ';'"},
	}}}}

	outcome, err := Run(context.Background(), client, "bad", []TestCase{
		{Ordinal: 1, Input: "", Output: ""},
	}, 1000, 256)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if outcome.Verdict != VerdictCE || outcome.TotalCount != 1 {
		t.Errorf("outcome = %+v", outcome)
	}
	if outcome.CompileLog == nil || !strings.Contains(*outcome.CompileLog, "expected") {
		t.Errorf("compile log = %v", outcome.CompileLog)
	}
	if len(client.deleted) != 0 {
		t.Errorf("no cached file should be deleted on CE, got %v", client.deleted)
	}
}

func TestCompileLogSanitizesSensitivePathsAndControlCharacters(t *testing.T) {
	result := compileLog(judge.Result{Files: map[string]string{
		"stderr": "/home/alice/private/project/a.cc:3:5: \x1b[31merror:\x1b[0m expected ';'\x00\n" +
			"/usr/include/c++/11/vector:9:3: note: keep useful system diagnostics",
	}})
	if result == nil {
		t.Fatal("compile log is nil")
	}
	log := *result
	for _, unwanted := range []string{"/home/alice", "private/project", "\x00", "\x1b", "[31m", "[0m"} {
		if strings.Contains(log, unwanted) {
			t.Errorf("sanitized compile log contains %q: %q", unwanted, log)
		}
	}
	for _, wanted := range []string{"[redacted-path]:3:5", "error: expected ';'", "/usr/include/c++/11/vector:9:3", "note: keep useful"} {
		if !strings.Contains(log, wanted) {
			t.Errorf("sanitized compile log does not contain %q: %q", wanted, log)
		}
	}
}

func TestRunSystemError(t *testing.T) {
	client := &fakeClient{err: errors.New("judge down")}
	if _, err := Run(context.Background(), client, "int main(){}", []TestCase{
		{Ordinal: 1, Input: "", Output: ""},
	}, 1000, 256); err == nil {
		t.Fatal("expected system error")
	}
}

func TestDeleteCachedFileLogsFailure(t *testing.T) {
	var logs bytes.Buffer
	previousLogger := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previousLogger) })

	client := &fakeClient{deleteErr: errors.New("cache unavailable")}
	deleteCachedFile(client, "exe-1")

	if !strings.Contains(logs.String(), "delete cached executable") ||
		!strings.Contains(logs.String(), "exe-1") ||
		!strings.Contains(logs.String(), "cache unavailable") {
		t.Errorf("delete failure log = %q", logs.String())
	}
}

func TestRunNoTestCases(t *testing.T) {
	client := &fakeClient{}
	outcome, err := Run(context.Background(), client, "int main(){}", nil, 1000, 256)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if outcome.Verdict != VerdictSE || outcome.TotalCount != 0 {
		t.Errorf("outcome = %+v", outcome)
	}
}

func TestTruncateLog(t *testing.T) {
	text := strings.Repeat("x", compileLogMax+100)
	result := truncateLog(text, compileLogMax)
	if result == nil || !strings.HasSuffix(*result, "... (truncated)") {
		t.Fatalf("truncated log = %v", result)
	}
	if len(*result) > compileLogMax {
		t.Errorf("truncated log length = %d, limit = %d", len(*result), compileLogMax)
	}
}
