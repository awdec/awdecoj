package config

import "testing"

func TestLoadDevelopmentDefaultsToLoopback(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	t.Setenv("API_ADDR", "")
	t.Setenv("DATABASE_URL", "")
	t.Setenv("COOKIE_SECURE", "")
	t.Setenv("SUBMIT_RATE_IP_PER_MIN", "")
	t.Setenv("SUBMIT_RATE_SESSION_PER_MIN", "")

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
}

func TestLoadProductionRejectsInsecureCookie(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("DATABASE_URL", "postgres://example.invalid/oj")
	t.Setenv("COOKIE_SECURE", "false")

	if _, err := Load(); err == nil {
		t.Fatal("Load() must reject COOKIE_SECURE=false in production")
	}
}
