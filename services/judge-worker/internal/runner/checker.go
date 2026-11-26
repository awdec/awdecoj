package runner

import (
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
)

const (
	CheckerStandard = "standard"
	CheckerFloatEps = "float_eps"

	DefaultFloatAbsEps = 1e-6
	DefaultFloatRelEps = 1e-6
	MaxFloatEps        = 1.0
)

// CheckerConfig configures optional tolerance thresholds for float_eps comparison.
type CheckerConfig struct {
	AbsEps float64 `json:"absEps"`
	RelEps float64 `json:"relEps"`
}

// CheckerSpec describes how a test set compares program output against expected output.
type CheckerSpec struct {
	Type   string
	AbsEps float64
	RelEps float64
}

// DefaultChecker returns the standard token-equality checker specification.
func DefaultChecker() CheckerSpec {
	return CheckerSpec{Type: CheckerStandard}
}

// NormalizeCheckerConfig parses and validates checkerType and optional JSON configuration.
func NormalizeCheckerConfig(checkerType string, raw []byte) (CheckerSpec, CheckerConfig, error) {
	trimmed := strings.TrimSpace(checkerType)
	if trimmed == "" || trimmed == CheckerStandard {
		return CheckerSpec{Type: CheckerStandard}, CheckerConfig{}, nil
	}
	if trimmed != CheckerFloatEps {
		return CheckerSpec{}, CheckerConfig{}, fmt.Errorf("unsupported checkerType %q", checkerType)
	}

	cfg := CheckerConfig{
		AbsEps: DefaultFloatAbsEps,
		RelEps: DefaultFloatRelEps,
	}
	if len(raw) > 0 && string(raw) != "{}" && string(raw) != "null" {
		type partialCfg struct {
			AbsEps *float64 `json:"absEps"`
			RelEps *float64 `json:"relEps"`
		}
		var parsed partialCfg
		if err := json.Unmarshal(raw, &parsed); err != nil {
			return CheckerSpec{}, CheckerConfig{}, fmt.Errorf("invalid checkerConfig: %w", err)
		}
		if parsed.AbsEps != nil {
			cfg.AbsEps = *parsed.AbsEps
		}
		if parsed.RelEps != nil {
			cfg.RelEps = *parsed.RelEps
		}
	}

	if err := validateEps("absEps", cfg.AbsEps); err != nil {
		return CheckerSpec{}, CheckerConfig{}, err
	}
	if err := validateEps("relEps", cfg.RelEps); err != nil {
		return CheckerSpec{}, CheckerConfig{}, err
	}
	if cfg.AbsEps == 0 && cfg.RelEps == 0 {
		return CheckerSpec{}, CheckerConfig{}, fmt.Errorf("absEps and relEps cannot both be 0")
	}

	return CheckerSpec{
		Type:   CheckerFloatEps,
		AbsEps: cfg.AbsEps,
		RelEps: cfg.RelEps,
	}, cfg, nil
}

func validateEps(name string, v float64) error {
	if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > MaxFloatEps {
		return fmt.Errorf("%s must be a finite number in [0, 1]", name)
	}
	return nil
}

// OutputsMatch evaluates expected and actual stdout according to checker.
func OutputsMatch(checker CheckerSpec, expected, actual string) bool {
	if checker.Type == CheckerFloatEps {
		absEps := checker.AbsEps
		relEps := checker.RelEps
		if absEps == 0 && relEps == 0 {
			absEps = DefaultFloatAbsEps
			relEps = DefaultFloatRelEps
		}
		return CompareFloatEps(expected, actual, absEps, relEps)
	}
	return slices.Equal(strings.Fields(expected), strings.Fields(actual))
}

// CompareFloatEps checks token-by-token numeric outputs using absolute or relative tolerance,
// explicitly rejecting NaN and Inf values. Non-numeric tokens fall back to exact equality.
func CompareFloatEps(expected, actual string, absEps, relEps float64) bool {
	expTokens := strings.Fields(expected)
	actTokens := strings.Fields(actual)
	if len(expTokens) != len(actTokens) {
		return false
	}
	for i := range expTokens {
		expVal, expErr := strconv.ParseFloat(expTokens[i], 64)
		actVal, actErr := strconv.ParseFloat(actTokens[i], 64)
		if expErr == nil || actErr == nil {
			if expErr != nil || actErr != nil {
				return false
			}
			if math.IsNaN(expVal) || math.IsInf(expVal, 0) || math.IsNaN(actVal) || math.IsInf(actVal, 0) {
				return false
			}
			diff := math.Abs(expVal - actVal)
			scale := math.Max(math.Abs(expVal), math.Abs(actVal))
			if diff > absEps && diff > relEps*scale {
				return false
			}
			continue
		}
		if expTokens[i] != actTokens[i] {
			return false
		}
	}
	return true
}
