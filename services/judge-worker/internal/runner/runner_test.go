package runner

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
)

type fakeClient struct {
	responses [][]judge.Result
	requests  []judge.Request
	err       error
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
	return nil
}

func compileAccepted() []judge.Result {
	return []judge.Result{{
		Status:     judge.StatusAccepted,
		ExitStatus: 0,
		FileIDs:    map[string]string{"a": "exe-1"},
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

func TestRunACIgnoresWhitespace(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("3\n"),
		runAccepted("  6  \n"),
	}}

	outcome, err := Run(
		context.Background(),
		client,
		"int main(){}",
		[]TestCase{{Ordinal: 1, Input: "1 2\n", Output: "3\n"}, {Ordinal: 2, Input: "3 3\n", Output: "6\n"}},
		1000,
		256,
	)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if outcome.Verdict != VerdictAC || outcome.PassedCount != 2 || outcome.TotalCount != 2 {
		t.Errorf("outcome = %+v", outcome)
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

func TestRunWA(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("4\n"),
	}}

	outcome, err := Run(context.Background(), client, "int main(){}", []TestCase{
		{Ordinal: 1, Input: "1 2\n", Output: "3\n"},
	}, 1000, 256)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if outcome.Verdict != VerdictWA || outcome.PassedCount != 0 || outcome.TotalCount != 1 {
		t.Errorf("outcome = %+v", outcome)
	}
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
		{judge.StatusOutputLimitExceeded, VerdictWA},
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

func TestRunSystemError(t *testing.T) {
	client := &fakeClient{err: errors.New("judge down")}
	if _, err := Run(context.Background(), client, "int main(){}", []TestCase{
		{Ordinal: 1, Input: "", Output: ""},
	}, 1000, 256); err == nil {
		t.Fatal("expected system error")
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
	if len(*result) > compileLogMax+len("\n... (truncated)") {
		t.Errorf("truncated log length = %d", len(*result))
	}
}
