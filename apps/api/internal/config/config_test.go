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
	t.Setenv("SUBMIT_DAILY_QUOTA_PROBLEM_SETTER", "")
	t.Setenv("SUBMIT_DAILY_QUOTA_ADMIN", "")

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
	if cfg.SubmitDailyQuotaProblemSetter != 500 {
		t.Fatalf("SubmitDailyQuotaProblemSetter = %d, want 500", cfg.SubmitDailyQuotaProblemSetter)
	}
	if cfg.SubmitDailyQuotaAdmin != 2000 {
		t.Fatalf("SubmitDailyQuotaAdmin = %d, want 2000", cfg.SubmitDailyQuotaAdmin)
	}
}

func TestLoadSubmitQuotaOverrides(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	t.Setenv("SUBMIT_MAX_IN_FLIGHT", "5")
	t.Setenv("SUBMIT_DAILY_QUOTA", "1000")
	t.Setenv("SUBMIT_DAILY_QUOTA_PROBLEM_SETTER", "")
	t.Setenv("SUBMIT_DAILY_QUOTA_ADMIN", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.SubmitMaxInFlight != 5 || cfg.SubmitDailyQuota != 1000 || cfg.SubmitDailyQuotaProblemSetter != 1000 || cfg.SubmitDailyQuotaAdmin != 2000 {
		t.Fatalf(
			"quotas = (%d, %d, %d, %d), want (5, 1000, 1000, 2000)",
			cfg.SubmitMaxInFlight,
			cfg.SubmitDailyQuota,
			cfg.SubmitDailyQuotaProblemSetter,
			cfg.SubmitDailyQuotaAdmin,
		)
	}

	// SUBMIT_DAILY_QUOTA=0 disables daily quotas for all roles unless explicitly overridden.
	t.Setenv("SUBMIT_DAILY_QUOTA", "0")
	cfg, err = Load()
	if err != nil {
		t.Fatalf("Load() with SUBMIT_DAILY_QUOTA=0 error = %v", err)
	}
	if cfg.SubmitDailyQuota != 0 || cfg.SubmitDailyQuotaProblemSetter != 0 || cfg.SubmitDailyQuotaAdmin != 0 {
		t.Fatalf(
			"disabled quotas = (%d, %d, %d), want (0, 0, 0)",
			cfg.SubmitDailyQuota,
			cfg.SubmitDailyQuotaProblemSetter,
			cfg.SubmitDailyQuotaAdmin,
		)
	}

	t.Setenv("SUBMIT_DAILY_QUOTA", "200")
	t.Setenv("SUBMIT_DAILY_QUOTA_PROBLEM_SETTER", "800")
	t.Setenv("SUBMIT_DAILY_QUOTA_ADMIN", "5000")
	cfg, err = Load()
	if err != nil {
		t.Fatalf("Load() with role quota overrides error = %v", err)
	}
	if cfg.SubmitDailyQuotaProblemSetter != 800 || cfg.SubmitDailyQuotaAdmin != 5000 {
		t.Fatalf(
			"role quotas = (%d, %d), want (800, 5000)",
			cfg.SubmitDailyQuotaProblemSetter,
			cfg.SubmitDailyQuotaAdmin,
		)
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

	t.Setenv("SUBMIT_DAILY_QUOTA", "200")
	t.Setenv("SUBMIT_DAILY_QUOTA_PROBLEM_SETTER", "-1")
	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject negative SUBMIT_DAILY_QUOTA_PROBLEM_SETTER")
	}

	t.Setenv("SUBMIT_DAILY_QUOTA_PROBLEM_SETTER", "500")
	t.Setenv("SUBMIT_DAILY_QUOTA_ADMIN", "-1")
	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject negative SUBMIT_DAILY_QUOTA_ADMIN")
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
