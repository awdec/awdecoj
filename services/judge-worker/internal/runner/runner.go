// Package runner turns a claimed submission into a go-judge verdict.
package runner

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
)

const (
	VerdictAC  = "AC"
	VerdictWA  = "WA"
	VerdictTLE = "TLE"
	VerdictMLE = "MLE"
	VerdictRE  = "RE"
	VerdictCE  = "CE"
	VerdictSE  = "SE"

	compileCPULimit   = 10 * time.Second
	compileClockLimit = 20 * time.Second
	compileMemory     = 512 << 20
	compileOutputMax  = 64 << 10
	compileLogMax     = 16 << 10
	testOutputMax     = 16 << 20
)

type Client interface {
	Run(ctx context.Context, request judge.Request) ([]judge.Result, error)
	DeleteFile(ctx context.Context, fileID string) error
}

type TestCase struct {
	Ordinal int32
	Input   string
	Output  string
}

type Outcome struct {
	Verdict     string
	PassedCount int32
	TotalCount  int32
	TimeMs      *int32
	MemoryKb    *int32
	CompileLog  *string
}

func Run(
	ctx context.Context,
	client Client,
	sourceCode string,
	testCases []TestCase,
	timeLimitMs int32,
	memoryLimitMb int32,
) (Outcome, error) {
	total := int32(len(testCases))
	if total == 0 {
		return Outcome{Verdict: VerdictSE, TotalCount: 0}, nil
	}

	compileCtx, cancelCompile := context.WithTimeout(ctx, 30*time.Second)
	defer cancelCompile()

	compileResult, err := client.Run(compileCtx, compileRequest(sourceCode))
	if err != nil {
		return Outcome{}, fmt.Errorf("compile submission: %w", err)
	}
	compiled := compileResult[0]
	if isSystemStatus(compiled.Status) {
		return Outcome{}, fmt.Errorf("go-judge compile status %q: %s", compiled.Status, compiled.Error)
	}
	if compiled.Status != judge.StatusAccepted || compiled.ExitStatus != 0 {
		return Outcome{
			Verdict:    VerdictCE,
			TotalCount: total,
			CompileLog: compileLog(compiled),
		}, nil
	}

	executableID := compiled.FileIDs["a"]
	if executableID == "" {
		return Outcome{}, fmt.Errorf("go-judge did not return a cached executable")
	}
	defer deleteCachedFile(client, executableID)

	passed := int32(0)
	var maxTimeNs int64
	var maxMemoryBytes int64

	for _, testCase := range testCases {
		runCtx, cancelRun := context.WithTimeout(ctx, runTimeout(timeLimitMs))
		result, err := client.Run(runCtx, runRequest(testCase.Input, executableID, timeLimitMs, memoryLimitMb))
		cancelRun()
		if err != nil {
			return Outcome{}, fmt.Errorf("run test case %d: %w", testCase.Ordinal, err)
		}

		executed := result[0]
		if executed.Time > maxTimeNs {
			maxTimeNs = executed.Time
		}
		if executed.Memory > maxMemoryBytes {
			maxMemoryBytes = executed.Memory
		}

		if isSystemStatus(executed.Status) {
			return Outcome{}, fmt.Errorf(
				"go-judge test case %d status %q: %s",
				testCase.Ordinal,
				executed.Status,
				executed.Error,
			)
		}

		verdict := verdictFor(executed)
		if verdict != "" {
			timeMs, memoryKb := metrics(maxTimeNs, maxMemoryBytes)
			return Outcome{
				Verdict:     verdict,
				PassedCount: passed,
				TotalCount:  total,
				TimeMs:      timeMs,
				MemoryKb:    memoryKb,
			}, nil
		}

		if !equalTokens(testCase.Output, executed.Files["stdout"]) {
			timeMs, memoryKb := metrics(maxTimeNs, maxMemoryBytes)
			return Outcome{
				Verdict:     VerdictWA,
				PassedCount: passed,
				TotalCount:  total,
				TimeMs:      timeMs,
				MemoryKb:    memoryKb,
			}, nil
		}

		passed++
	}

	timeMs, memoryKb := metrics(maxTimeNs, maxMemoryBytes)
	return Outcome{
		Verdict:     VerdictAC,
		PassedCount: passed,
		TotalCount:  total,
		TimeMs:      timeMs,
		MemoryKb:    memoryKb,
	}, nil
}

func compileRequest(sourceCode string) judge.Request {
	return judge.Request{
		Cmd: []judge.Cmd{{
			Args: []string{"/usr/bin/g++", "-std=c++20", "-O2", "-pipe", "-o", "a", "a.cc"},
			Env:  runtimeEnvironment(),
			Files: []any{
				judge.MemoryFile{Content: ""},
				judge.Collector{Name: "stdout", Max: compileOutputMax},
				judge.Collector{Name: "stderr", Max: compileOutputMax},
			},
			CPULimit:      int64(compileCPULimit),
			ClockLimit:    int64(compileClockLimit),
			MemoryLimit:   compileMemory,
			ProcLimit:     64,
			StackLimit:    64 << 20,
			CopyIn:        map[string]any{"a.cc": judge.MemoryFile{Content: sourceCode}},
			CopyOutCached: []string{"a"},
			CopyOutMax:    compileOutputMax,
		}},
	}
}

func runRequest(input, executableID string, timeLimitMs, memoryLimitMb int32) judge.Request {
	cpuLimit := int64(timeLimitMs) * int64(time.Millisecond)
	clockLimit := cpuLimit*2 + int64(time.Second)
	return judge.Request{
		Cmd: []judge.Cmd{{
			Args: []string{"a"},
			Env:  runtimeEnvironment(),
			Files: []any{
				judge.MemoryFile{Content: input},
				judge.Collector{Name: "stdout", Max: testOutputMax},
				judge.Collector{Name: "stderr", Max: 64 << 10},
			},
			CPULimit:    cpuLimit,
			ClockLimit:  clockLimit,
			MemoryLimit: int64(memoryLimitMb) << 20,
			ProcLimit:   64,
			StackLimit:  64 << 20,
			CopyIn:      map[string]any{"a": judge.PreparedFile{FileID: executableID}},
			CopyOutMax:  testOutputMax,
		}},
	}
}

func runtimeEnvironment() []string {
	return []string{
		"PATH=/usr/bin:/bin",
		"LANG=C.UTF-8",
		"HOME=/tmp",
		"TMPDIR=/tmp",
	}
}

func verdictFor(result judge.Result) string {
	switch result.Status {
	case judge.StatusAccepted:
		if result.ExitStatus != 0 {
			return VerdictRE
		}
		return ""
	case judge.StatusTimeLimitExceeded:
		return VerdictTLE
	case judge.StatusMemoryLimitExceeded:
		return VerdictMLE
	case judge.StatusOutputLimitExceeded:
		return VerdictWA
	case judge.StatusNonzeroExitStatus, judge.StatusSignalled, judge.StatusDangerousSyscall:
		return VerdictRE
	default:
		return VerdictRE
	}
}

func isSystemStatus(status string) bool {
	return status == judge.StatusInternalError || status == judge.StatusFileError
}

func equalTokens(expected, actual string) bool {
	return slices.Equal(strings.Fields(expected), strings.Fields(actual))
}

func metrics(timeNs, memoryBytes int64) (*int32, *int32) {
	timeMs := int32((timeNs + 999_999) / 1_000_000)
	memoryKb := int32(memoryBytes / 1024)
	return &timeMs, &memoryKb
}

func runTimeout(timeLimitMs int32) time.Duration {
	return time.Duration(timeLimitMs)*3*time.Millisecond + 5*time.Second
}

func compileLog(result judge.Result) *string {
	text := result.Files["stderr"]
	if strings.TrimSpace(text) == "" {
		text = result.Files["stdout"]
	}
	if strings.TrimSpace(text) == "" {
		text = fmt.Sprintf("compiler exited with status %q (exit code %d)", result.Status, result.ExitStatus)
	}
	return truncateLog(text, compileLogMax)
}

func truncateLog(text string, maxBytes int) *string {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	if len(text) > maxBytes {
		text = text[:maxBytes]
		for len(text) > 0 && !utf8.ValidString(text) {
			text = text[:len(text)-1]
		}
		text += "\n... (truncated)"
	}
	return &text
}

func deleteCachedFile(client Client, fileID string) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = client.DeleteFile(ctx, fileID)
}
