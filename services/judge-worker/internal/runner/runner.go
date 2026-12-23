// Package runner turns a claimed submission into a go-judge verdict.
package runner

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
)

const (
	LanguageCpp20   = "cpp20"
	LanguagePython3 = "python3"

	VerdictAC  = "AC"
	VerdictWA  = "WA"
	VerdictTLE = "TLE"
	VerdictMLE = "MLE"
	VerdictRE  = "RE"
	VerdictOLE = "OLE"
	VerdictCE  = "CE"
	VerdictSE  = "SE"

	StageCompiling = "COMPILING"
	StageRunning   = "RUNNING"

	JudgeModeICPC = "icpc"
	JudgeModeIOI  = "ioi"

	compileCPULimit      = 10 * time.Second
	compileClockLimit    = 20 * time.Second
	compileMemory        = 512 << 20
	compileOutputMax     = 64 << 10
	compileExecutableMax = 64 << 20
	compileBytecodeMax   = 16 << 20
	compileLogMax        = 16 << 10
	testOutputMax        = 16 << 20
	sampleOutputMax      = 4 << 10
)

type Client interface {
	Run(ctx context.Context, request judge.Request) ([]judge.Result, error)
	DeleteFile(ctx context.Context, fileID string) error
}

type TestCase struct {
	Ordinal  int32
	IsSample bool
	Input    string
	Output   string
}

// TestResult holds only sanitized per-case metrics and verdict; never input/output text.
type TestResult struct {
	Ordinal  int32
	IsSample bool
	Verdict  string
	TimeMs   int32
	MemoryKb int32
}

type Outcome struct {
	Verdict       string
	PassedCount   int32
	Score         *float64
	TotalCount    int32
	ExecutedCount int32
	TimeMs        *int32
	MemoryKb      *int32
	CompileLog    *string
	TestResults   []TestResult
}

type RunParams struct {
	Language      string
	JudgeMode     string
	SourceCode    string
	TestCases     []TestCase
	TimeLimitMs   int32
	MemoryLimitMb int32
	Checker       CheckerSpec
	OnStage       func(stage string, currentCase int32)
}

type SampleInputCase struct {
	Ordinal        int32
	Input          string
	ExpectedOutput *string
}

type SampleCaseOutcome struct {
	Ordinal        int32   `json:"ordinal"`
	Input          string  `json:"input"`
	ExpectedOutput *string `json:"expectedOutput"`
	ActualOutput   string  `json:"actualOutput"`
	Verdict        string  `json:"verdict"`
	TimeMs         int32   `json:"timeMs"`
	MemoryKb       int32   `json:"memoryKb"`
}

type SampleRunParams struct {
	Language      string
	SourceCode    string
	Cases         []SampleInputCase
	TimeLimitMs   int32
	MemoryLimitMb int32
	Checker       CheckerSpec
}

type SampleRunOutcome struct {
	Verdict    string
	CompileLog *string
	Cases      []SampleCaseOutcome
}

type languageSpec struct {
	artifactKey string
	compileReq  func(sourceCode string) judge.Request
	runReq      func(input, artifactID string, timeLimitMs, memoryLimitMb int32) judge.Request
}

var languages = map[string]languageSpec{
	LanguageCpp20: {
		artifactKey: "a",
		compileReq:  compileCppRequest,
		runReq:      runCppRequest,
	},
	LanguagePython3: {
		artifactKey: "main.pyc",
		compileReq:  compilePythonRequest,
		runReq:      runPythonRequest,
	},
}

// IsSupportedLanguage reports whether the given language identifier is supported.
func IsSupportedLanguage(language string) bool {
	_, ok := languages[language]
	return ok
}

// Run compiles and executes a C++20 submission across all test cases.
func Run(
	ctx context.Context,
	client Client,
	sourceCode string,
	testCases []TestCase,
	timeLimitMs int32,
	memoryLimitMb int32,
) (Outcome, error) {
	return RunSubmission(ctx, client, RunParams{
		Language:      LanguageCpp20,
		SourceCode:    sourceCode,
		TestCases:     testCases,
		TimeLimitMs:   timeLimitMs,
		MemoryLimitMb: memoryLimitMb,
	})
}

// RunSubmission compiles/syntax-checks and runs a submission across all test cases
// in the configured language, returning overall summary and sanitized per-case results.
func RunSubmission(ctx context.Context, client Client, params RunParams) (Outcome, error) {
	total := int32(len(params.TestCases))
	if total == 0 {
		return Outcome{Verdict: VerdictSE, TotalCount: 0}, nil
	}

	lang := params.Language
	if lang == "" {
		lang = LanguageCpp20
	}
	spec, ok := languages[lang]
	if !ok {
		return Outcome{Verdict: VerdictSE, TotalCount: total}, nil
	}

	compileCtx, cancelCompile := context.WithTimeout(ctx, 30*time.Second)
	defer cancelCompile()

	compileResult, err := client.Run(compileCtx, spec.compileReq(params.SourceCode))
	if err != nil {
		return Outcome{}, fmt.Errorf("compile submission (%s): %w", lang, err)
	}
	compiled := compileResult[0]
	if isSystemStatus(compiled.Status) {
		return Outcome{}, fmt.Errorf("go-judge compile status %q: %s", compiled.Status, compiled.Error)
	}
	if compiled.Status != judge.StatusAccepted || compiled.ExitStatus != 0 {
		out := Outcome{
			Verdict:    VerdictCE,
			TotalCount: total,
			CompileLog: compileLog(compiled),
		}
		if params.JudgeMode == JudgeModeIOI {
			zero := 0.0
			out.Score = &zero
		}
		return out, nil
	}

	artifactID := compiled.FileIDs[spec.artifactKey]
	if artifactID == "" {
		return Outcome{}, fmt.Errorf("go-judge did not return cached artifact %q", spec.artifactKey)
	}
	defer deleteCachedFile(client, artifactID)

	if params.OnStage != nil {
		params.OnStage(StageRunning, 0)
	}

	passed := int32(0)
	firstFailVerdict := ""
	var maxTimeNs int64
	var maxMemoryBytes int64
	executedCount := int32(0)
	testResults := make([]TestResult, 0, len(params.TestCases))
	isICPC := params.JudgeMode == JudgeModeICPC
	isIOI := params.JudgeMode == JudgeModeIOI

	for idx, testCase := range params.TestCases {
		runCtx, cancelRun := context.WithTimeout(ctx, runTimeout(params.TimeLimitMs))
		result, err := client.Run(
			runCtx,
			spec.runReq(testCase.Input, artifactID, params.TimeLimitMs, params.MemoryLimitMb),
		)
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

		executedCount = int32(idx + 1)
		caseVerdict := verdictFor(executed)
		if caseVerdict == "" {
			if OutputsMatch(params.Checker, testCase.Output, executed.Files["stdout"]) {
				caseVerdict = VerdictAC
			} else {
				caseVerdict = VerdictWA
			}
		}

		if caseVerdict == VerdictAC {
			passed++
		} else if firstFailVerdict == "" {
			firstFailVerdict = caseVerdict
		}

		// ICPC 赛制不记录通过测试点数与逐点结果，遇到首个未通过测试点即终止评测。
		if !isICPC {
			caseTimeMs, caseMemKb := caseMetrics(executed.Time, executed.Memory)
			testResults = append(testResults, TestResult{
				Ordinal:  testCase.Ordinal,
				IsSample: testCase.IsSample,
				Verdict:  caseVerdict,
				TimeMs:   caseTimeMs,
				MemoryKb: caseMemKb,
			})
		}

		if params.OnStage != nil {
			params.OnStage(StageRunning, int32(idx+1))
		}

		if isICPC && caseVerdict != VerdictAC {
			break
		}
	}

	overallVerdict := VerdictAC
	if firstFailVerdict != "" {
		overallVerdict = firstFailVerdict
	}

	timeMs, memoryKb := metrics(maxTimeNs, maxMemoryBytes)
	out := Outcome{
		Verdict:     overallVerdict,
		TotalCount:  total,
		TimeMs:      timeMs,
		MemoryKb:    memoryKb,
		TestResults: testResults,
	}
	if !isICPC {
		out.PassedCount = passed
	}
	if isIOI {
		score := math.Round(float64(passed)*10000/float64(total)) / 100
		out.Score = &score
	}
	out.ExecutedCount = executedCount
	return out, nil
}

// RunSamples compiles and executes only public sample inputs or a custom short input.
func RunSamples(ctx context.Context, client Client, params SampleRunParams) (SampleRunOutcome, error) {
	if len(params.Cases) == 0 {
		return SampleRunOutcome{Verdict: VerdictSE, Cases: []SampleCaseOutcome{}}, nil
	}

	lang := params.Language
	if lang == "" {
		lang = LanguageCpp20
	}
	spec, ok := languages[lang]
	if !ok {
		return SampleRunOutcome{Verdict: VerdictSE, Cases: []SampleCaseOutcome{}}, nil
	}

	compileCtx, cancelCompile := context.WithTimeout(ctx, 30*time.Second)
	defer cancelCompile()

	compileResult, err := client.Run(compileCtx, spec.compileReq(params.SourceCode))
	if err != nil {
		return SampleRunOutcome{}, fmt.Errorf("compile sample run (%s): %w", lang, err)
	}
	compiled := compileResult[0]
	if isSystemStatus(compiled.Status) {
		return SampleRunOutcome{}, fmt.Errorf("go-judge sample compile status %q: %s", compiled.Status, compiled.Error)
	}
	if compiled.Status != judge.StatusAccepted || compiled.ExitStatus != 0 {
		return SampleRunOutcome{
			Verdict:    VerdictCE,
			CompileLog: compileLog(compiled),
			Cases:      []SampleCaseOutcome{},
		}, nil
	}

	artifactID := compiled.FileIDs[spec.artifactKey]
	if artifactID == "" {
		return SampleRunOutcome{}, fmt.Errorf("go-judge did not return cached artifact %q", spec.artifactKey)
	}
	defer deleteCachedFile(client, artifactID)

	firstFailVerdict := ""
	cases := make([]SampleCaseOutcome, 0, len(params.Cases))

	for _, item := range params.Cases {
		runCtx, cancelRun := context.WithTimeout(ctx, runTimeout(params.TimeLimitMs))
		result, err := client.Run(
			runCtx,
			spec.runReq(item.Input, artifactID, params.TimeLimitMs, params.MemoryLimitMb),
		)
		cancelRun()
		if err != nil {
			return SampleRunOutcome{}, fmt.Errorf("run sample case %d: %w", item.Ordinal, err)
		}

		executed := result[0]
		if isSystemStatus(executed.Status) {
			return SampleRunOutcome{}, fmt.Errorf("go-judge sample case %d status %q: %s", item.Ordinal, executed.Status, executed.Error)
		}

		rawOut := executed.Files["stdout"]
		caseVerdict := verdictFor(executed)
		if caseVerdict == "" {
			if item.ExpectedOutput == nil || OutputsMatch(params.Checker, *item.ExpectedOutput, rawOut) {
				caseVerdict = VerdictAC
			} else {
				caseVerdict = VerdictWA
			}
		}
		if caseVerdict != VerdictAC && firstFailVerdict == "" {
			firstFailVerdict = caseVerdict
		}

		tMs, mKb := caseMetrics(executed.Time, executed.Memory)
		cases = append(cases, SampleCaseOutcome{
			Ordinal:        item.Ordinal,
			Input:          sanitizeSampleText(item.Input, sampleOutputMax),
			ExpectedOutput: sanitizeOptionalSampleText(item.ExpectedOutput, sampleOutputMax),
			ActualOutput:   sanitizeSampleText(rawOut, sampleOutputMax),
			Verdict:        caseVerdict,
			TimeMs:         tMs,
			MemoryKb:       mKb,
		})
	}

	overall := VerdictAC
	if firstFailVerdict != "" {
		overall = firstFailVerdict
	}
	return SampleRunOutcome{
		Verdict: overall,
		Cases:   cases,
	}, nil
}

func sanitizeOptionalSampleText(value *string, maxBytes int) *string {
	if value == nil {
		return nil
	}
	cleaned := sanitizeSampleText(*value, maxBytes)
	return &cleaned
}

func sanitizeSampleText(text string, maxBytes int) string {
	cleaned := strings.Map(func(r rune) rune {
		if r == '\n' || r == '\t' {
			return r
		}
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, text)
	if len(cleaned) > maxBytes {
		const marker = "\n... (truncated)"
		cleaned = cleaned[:maxBytes-len(marker)]
		for len(cleaned) > 0 && !utf8.ValidString(cleaned) {
			cleaned = cleaned[:len(cleaned)-1]
		}
		cleaned += marker
	}
	return cleaned
}

func compileRequest(sourceCode string) judge.Request {
	return compileCppRequest(sourceCode)
}

func compileCppRequest(sourceCode string) judge.Request {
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
			CopyOutMax:    compileExecutableMax,
		}},
	}
}

func runCppRequest(input, executableID string, timeLimitMs, memoryLimitMb int32) judge.Request {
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
			ProcLimit:   8,
			StackLimit:  64 << 20,
			CopyIn:      map[string]any{"a": judge.PreparedFile{FileID: executableID}},
			CopyOutMax:  testOutputMax,
		}},
	}
}

func compilePythonRequest(sourceCode string) judge.Request {
	const pyCompileScript = "import py_compile; py_compile.compile('main.py', cfile='main.pyc', dfile='main.py', doraise=True)"
	return judge.Request{
		Cmd: []judge.Cmd{{
			Args: []string{"/usr/bin/python3", "-I", "-B", "-c", pyCompileScript},
			Env:  pythonEnvironment(),
			Files: []any{
				judge.MemoryFile{Content: ""},
				judge.Collector{Name: "stdout", Max: compileOutputMax},
				judge.Collector{Name: "stderr", Max: compileOutputMax},
			},
			CPULimit:      int64(compileCPULimit),
			ClockLimit:    int64(compileClockLimit),
			MemoryLimit:   compileMemory,
			ProcLimit:     32,
			StackLimit:    64 << 20,
			CopyIn:        map[string]any{"main.py": judge.MemoryFile{Content: sourceCode}},
			CopyOutCached: []string{"main.pyc"},
			CopyOutMax:    compileBytecodeMax,
		}},
	}
}

func runPythonRequest(input, bytecodeID string, timeLimitMs, memoryLimitMb int32) judge.Request {
	cpuLimit := int64(timeLimitMs) * int64(time.Millisecond)
	clockLimit := cpuLimit*2 + int64(time.Second)
	return judge.Request{
		Cmd: []judge.Cmd{{
			Args: []string{"/usr/bin/python3", "-I", "-B", "main.pyc"},
			Env:  pythonEnvironment(),
			Files: []any{
				judge.MemoryFile{Content: input},
				judge.Collector{Name: "stdout", Max: testOutputMax},
				judge.Collector{Name: "stderr", Max: 64 << 10},
			},
			CPULimit:    cpuLimit,
			ClockLimit:  clockLimit,
			MemoryLimit: int64(memoryLimitMb) << 20,
			ProcLimit:   8,
			StackLimit:  64 << 20,
			CopyIn:      map[string]any{"main.pyc": judge.PreparedFile{FileID: bytecodeID}},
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

func pythonEnvironment() []string {
	return []string{
		"PATH=/usr/bin:/bin",
		"LANG=C.UTF-8",
		"HOME=/tmp",
		"TMPDIR=/tmp",
		"PYTHONIOENCODING=utf-8",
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
		return VerdictOLE
	case judge.StatusNonzeroExitStatus, judge.StatusSignalled, judge.StatusDangerousSyscall:
		return VerdictRE
	default:
		return VerdictRE
	}
}

func isSystemStatus(status string) bool {
	return status == judge.StatusInternalError || status == judge.StatusFileError
}

func caseMetrics(timeNs, memoryBytes int64) (int32, int32) {
	timeMs := int32((timeNs + 999_999) / 1_000_000)
	memoryKb := int32(memoryBytes / 1024)
	return timeMs, memoryKb
}

func metrics(timeNs, memoryBytes int64) (*int32, *int32) {
	timeMs, memoryKb := caseMetrics(timeNs, memoryBytes)
	return &timeMs, &memoryKb
}

func runTimeout(timeLimitMs int32) time.Duration {
	return time.Duration(timeLimitMs)*3*time.Millisecond + 5*time.Second
}

var (
	ansiEscapeSequence = regexp.MustCompile(`\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))`)
	sensitiveHostPath  = regexp.MustCompile(`/(?:home|root|Users|tmp|mnt)/[^\s:]*|/var/tmp/[^\s:]*`)
)

func compileLog(result judge.Result) *string {
	text := result.Files["stderr"]
	if strings.TrimSpace(text) == "" {
		text = result.Files["stdout"]
	}
	if strings.TrimSpace(text) == "" {
		text = fmt.Sprintf("compiler exited with status %q (exit code %d)", result.Status, result.ExitStatus)
	}
	return truncateLog(sanitizeCompileLog(text), compileLogMax)
}

func sanitizeCompileLog(text string) string {
	text = ansiEscapeSequence.ReplaceAllString(text, "")
	text = sensitiveHostPath.ReplaceAllString(text, "[redacted-path]")
	return strings.Map(func(r rune) rune {
		if r == '\n' || r == '\t' {
			return r
		}
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, text)
}

func truncateLog(text string, maxBytes int) *string {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	if len(text) > maxBytes {
		const marker = "\n... (truncated)"
		text = text[:maxBytes-len(marker)]
		for len(text) > 0 && !utf8.ValidString(text) {
			text = text[:len(text)-1]
		}
		text += marker
	}
	return &text
}

func deleteCachedFile(client Client, fileID string) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := client.DeleteFile(ctx, fileID); err != nil {
		slog.Warn("delete cached executable", "file_id", fileID, "error", err)
	}
}
