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
	if cfg.TestSetCacheDir != ".data/testset-cache" || cfg.TestSetCacheMaxBytes != 1<<30 {
		t.Fatalf("cache defaults = %q, %d", cfg.TestSetCacheDir, cfg.TestSetCacheMaxBytes)
	}
}

func TestLoadRejectsInvalidCacheCapacity(t *testing.T) {
	t.Setenv("WORKER_TESTSET_CACHE_MAX_BYTES", "0")
	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject a zero test-set cache capacity")
	}
}
