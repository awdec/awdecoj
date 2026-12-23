package runner

import (
	"context"
	"testing"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
)

func modeTestCases(n int) []TestCase {
	cases := make([]TestCase, 0, n)
	for i := 1; i <= n; i++ {
		cases = append(cases, TestCase{
			Ordinal: int32(i),
			Input:   "1 1\n",
			Output:  "2\n",
		})
	}
	return cases
}

func TestRunSubmissionICPCStopsAtFirstFailure(t *testing.T) {
	// 第 1 点 AC，第 2 点 WA；不预置第 3/4 点的响应，若继续评测 fakeClient 会报 unexpected run。
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("2\n"),
		runAccepted("99\n"),
	}}
	var stages []int32
	out, err := RunSubmission(context.Background(), client, RunParams{
		Language:      LanguageCpp20,
		JudgeMode:     JudgeModeICPC,
		SourceCode:    "int main(){return 0;}",
		TestCases:     modeTestCases(4),
		TimeLimitMs:   1000,
		MemoryLimitMb: 256,
		OnStage:       func(_ string, current int32) { stages = append(stages, current) },
	})
	if err != nil {
		t.Fatalf("RunSubmission: %v", err)
	}
	if out.Verdict != VerdictWA {
		t.Fatalf("verdict = %s, want WA", out.Verdict)
	}
	if out.PassedCount != 0 || out.Score != nil {
		t.Fatalf("ICPC outcome must not record pass count or score: passed=%d score=%v", out.PassedCount, out.Score)
	}
	if len(out.TestResults) != 0 {
		t.Fatalf("ICPC outcome TestResults = %+v, want none recorded", out.TestResults)
	}
	if out.ExecutedCount != 2 {
		t.Fatalf("ExecutedCount = %d, want 2 (stopped at first non-AC)", out.ExecutedCount)
	}
	if len(client.requests) != 3 {
		t.Fatalf("sandbox requests = %d, want 3 (1 compile + 2 runs)", len(client.requests))
	}
	if last := stages[len(stages)-1]; last != 2 {
		t.Fatalf("last reported currentCase = %d, want 2", last)
	}
}

func TestRunSubmissionICPCAllPass(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("2\n"),
		runAccepted("2\n"),
	}}
	out, err := RunSubmission(context.Background(), client, RunParams{
		Language:   LanguageCpp20,
		JudgeMode:  JudgeModeICPC,
		SourceCode: "int main(){return 0;}",
		TestCases:  modeTestCases(2),
	})
	if err != nil {
		t.Fatalf("RunSubmission: %v", err)
	}
	if out.Verdict != VerdictAC || out.ExecutedCount != 2 || out.Score != nil || len(out.TestResults) != 0 {
		t.Fatalf("ICPC all-pass outcome = %+v", out)
	}
}

func TestRunSubmissionIOIEqualWeightScoring(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("2\n"),  // #1 AC
		runAccepted("99\n"), // #2 WA
		runAccepted("2\n"),  // #3 AC
	}}
	out, err := RunSubmission(context.Background(), client, RunParams{
		Language:   LanguageCpp20,
		JudgeMode:  JudgeModeIOI,
		SourceCode: "int main(){return 0;}",
		TestCases:  modeTestCases(3),
	})
	if err != nil {
		t.Fatalf("RunSubmission: %v", err)
	}
	if out.PassedCount != 2 || len(out.TestResults) != 3 {
		t.Fatalf("IOI must evaluate all test points: passed=%d results=%d", out.PassedCount, len(out.TestResults))
	}
	if out.Score == nil || *out.Score != 66.67 {
		t.Fatalf("IOI score = %v, want 66.67 (2/3 equal weight)", out.Score)
	}
	if out.TestResults[0].Verdict != VerdictAC || out.TestResults[1].Verdict != VerdictWA || out.TestResults[2].Verdict != VerdictAC {
		t.Fatalf("IOI per-point verdicts = %+v", out.TestResults)
	}

	full := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("2\n"),
		runAccepted("2\n"),
		runAccepted("2\n"),
	}}
	fullOut, err := RunSubmission(context.Background(), full, RunParams{
		Language:   LanguageCpp20,
		JudgeMode:  JudgeModeIOI,
		SourceCode: "int main(){return 0;}",
		TestCases:  modeTestCases(3),
	})
	if err != nil || fullOut.Score == nil || *fullOut.Score != 100 || fullOut.Verdict != VerdictAC {
		t.Fatalf("IOI full pass = (%+v, %v), want score 100 AC", fullOut, err)
	}
}

func TestRunSubmissionIOICEGetsZeroScore(t *testing.T) {
	client := &fakeClient{responses: [][]judge.Result{
		{{Status: judge.StatusAccepted, ExitStatus: 1, Files: map[string]string{"stderr": "error: bad"}}},
	}}
	out, err := RunSubmission(context.Background(), client, RunParams{
		Language:   LanguageCpp20,
		JudgeMode:  JudgeModeIOI,
		SourceCode: "invalid",
		TestCases:  modeTestCases(2),
	})
	if err != nil || out.Verdict != VerdictCE || out.Score == nil || *out.Score != 0 {
		t.Fatalf("IOI CE = (%+v, %v), want CE with score 0", out, err)
	}
}
