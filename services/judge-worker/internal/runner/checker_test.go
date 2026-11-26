package runner

import (
	"context"
	"testing"

	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
)

func TestNormalizeCheckerConfig(t *testing.T) {
	spec, cfg, err := NormalizeCheckerConfig("", nil)
	if err != nil || spec.Type != CheckerStandard || cfg != (CheckerConfig{}) {
		t.Fatalf("empty = (%+v, %+v, %v)", spec, cfg, err)
	}

	spec, cfg, err = NormalizeCheckerConfig("float_eps", []byte(`{}`))
	if err != nil || spec.Type != CheckerFloatEps || cfg.AbsEps != DefaultFloatAbsEps || cfg.RelEps != DefaultFloatRelEps {
		t.Fatalf("default float_eps = (%+v, %+v, %v)", spec, cfg, err)
	}

	spec, cfg, err = NormalizeCheckerConfig("float_eps", []byte(`{"absEps":1e-4,"relEps":1e-5}`))
	if err != nil || spec.AbsEps != 1e-4 || spec.RelEps != 1e-5 || cfg.AbsEps != 1e-4 {
		t.Fatalf("custom float_eps = (%+v, %+v, %v)", spec, cfg, err)
	}

	if _, _, err := NormalizeCheckerConfig("float_eps", []byte(`{"absEps":2}`)); err == nil {
		t.Fatal("expected error for absEps > 1")
	}
	if _, _, err := NormalizeCheckerConfig("float_eps", []byte(`{"absEps":0,"relEps":0}`)); err == nil {
		t.Fatal("expected error when both absEps and relEps are 0")
	}
	if _, _, err := NormalizeCheckerConfig("spj", nil); err == nil {
		t.Fatal("expected error for unsupported checker")
	}
}

func TestCompareFloatEps(t *testing.T) {
	cases := []struct {
		name     string
		expected string
		actual   string
		absEps   float64
		relEps   float64
		want     bool
	}{
		{"within absEps", "0.000000", "0.0000005\n", 1e-6, 1e-6, true},
		{"within relEps on large number", "1000000.0", "1000000.5", 1e-6, 1e-6, true},
		{"outside both eps", "1.000000", "1.000100", 1e-6, 1e-6, false},
		{"reject NaN", "1.0", "NaN", 1e-6, 1e-6, false},
		{"reject lowercase nan", "1.0", "nan", 1e-6, 1e-6, false},
		{"reject +Inf", "1.0", "+Inf", 1e-6, 1e-6, false},
		{"reject -inf", "1.0", "-inf", 1e-6, 1e-6, false},
		{"mixed text and float", "Case #1: 3.1415926", "Case #1: 3.1415929", 1e-6, 1e-6, true},
		{"token count mismatch", "1.0 2.0", "1.0", 1e-6, 1e-6, false},
		{"numeric vs non-numeric", "1.0", "one", 1e-6, 1e-6, false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := CompareFloatEps(tc.expected, tc.actual, tc.absEps, tc.relEps)
			if got != tc.want {
				t.Fatalf("CompareFloatEps(%q, %q) = %v, want %v", tc.expected, tc.actual, got, tc.want)
			}
		})
	}
}

func TestRunSubmissionFloatEpsDualLanguage(t *testing.T) {
	checker := CheckerSpec{Type: CheckerFloatEps, AbsEps: 1e-6, RelEps: 1e-6}
	tests := []TestCase{{Ordinal: 1, IsSample: true, Input: "1 3\n", Output: "0.3333333\n"}}

	cppClient := &fakeClient{responses: [][]judge.Result{
		compileAccepted(),
		runAccepted("0.333333\n"),
	}}
	outCpp, err := RunSubmission(context.Background(), cppClient, RunParams{
		Language: LanguageCpp20, SourceCode: "int main(){}", TestCases: tests,
		TimeLimitMs: 1000, MemoryLimitMb: 256, Checker: checker,
	})
	if err != nil || outCpp.Verdict != VerdictAC {
		t.Fatalf("cpp float_eps = (%+v, %v), want AC", outCpp, err)
	}

	pyClient := &fakeClient{responses: [][]judge.Result{
		compilePythonAccepted(),
		runAccepted("nan\n"),
	}}
	outPy, err := RunSubmission(context.Background(), pyClient, RunParams{
		Language: LanguagePython3, SourceCode: "print('nan')", TestCases: tests,
		TimeLimitMs: 1000, MemoryLimitMb: 256, Checker: checker,
	})
	if err != nil || outPy.Verdict != VerdictWA {
		t.Fatalf("python nan float_eps = (%+v, %v), want WA", outPy, err)
	}
}
