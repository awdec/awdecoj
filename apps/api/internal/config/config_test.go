package config

import "testing"

func TestLoadDevelopmentDefaultsToLoopback(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	t.Setenv("API_ADDR", "")
	t.Setenv("DATABASE_URL", "")
	t.Setenv("COOKIE_SECURE", "")
	t.Setenv("SUBMIT_RATE_IP_PER_MIN", "")
	t.Setenv("SUBMIT_RATE_SESSION_PER_MIN", "")
	t.Setenv("SUBMIT_MAX_IN_FLIGHT", "")
	t.Setenv("SUBMIT_DAILY_QUOTA", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.Addr != "127.0.0.1:8080" {
		t.Fatalf("Addr = %q, want loopback address", cfg.Addr)
	}
	if cfg.CookieSecure {
		t.Fatal("development cookie must allow local HTTP by default")
	}
	if cfg.SubmitMaxInFlight != 3 {
		t.Fatalf("SubmitMaxInFlight = %d, want 3", cfg.SubmitMaxInFlight)
	}
	if cfg.SubmitDailyQuota != 200 {
		t.Fatalf("SubmitDailyQuota = %d, want 200", cfg.SubmitDailyQuota)
	}
}

func TestLoadSubmitQuotaOverrides(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	t.Setenv("SUBMIT_MAX_IN_FLIGHT", "5")
	t.Setenv("SUBMIT_DAILY_QUOTA", "500")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.SubmitMaxInFlight != 5 || cfg.SubmitDailyQuota != 500 {
		t.Fatalf("quotas = (%d, %d), want (5, 500)", cfg.SubmitMaxInFlight, cfg.SubmitDailyQuota)
	}

	t.Setenv("SUBMIT_MAX_IN_FLIGHT", "-1")
	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject negative SUBMIT_MAX_IN_FLIGHT")
	}

	t.Setenv("SUBMIT_MAX_IN_FLIGHT", "3")
	t.Setenv("SUBMIT_DAILY_QUOTA", "-1")
	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject negative SUBMIT_DAILY_QUOTA")
	}
}

func TestLoadProductionRejectsInsecureCookie(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("DATABASE_URL", "postgres://example.invalid/oj")
	t.Setenv("COOKIE_SECURE", "false")

	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject COOKIE_SECURE=false in production")
	}
}
