package config

import "testing"

func TestLoadRejectsMoreThanThreeAttempts(t *testing.T) {
	t.Setenv("WORKER_MAX_ATTEMPTS", "4")
	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject attempts above the V0.1 maximum of three")
	}
}

func TestLoadDefaultsToThreeAttempts(t *testing.T) {
	t.Setenv("WORKER_MAX_ATTEMPTS", "")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.MaxAttempts != 3 {
		t.Fatalf("MaxAttempts = %d, want 3", cfg.MaxAttempts)
	}
}
