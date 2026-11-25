// Package config loads API configuration from the environment.
package config

import (
	"fmt"
	"log/slog"
	"os"
	"strconv"
)

const developmentDatabaseURL = "postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable"

// Config is the API runtime configuration.
type Config struct {
	Addr         string
	Env          string
	LogLevel     slog.Level
	DatabaseURL  string
	CookieSecure bool
}

// Load reads configuration from environment variables and applies safe defaults.
func Load() (Config, error) {
	env := envOrDefault("APP_ENV", "development")

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		if env == "production" {
			return Config{}, fmt.Errorf("DATABASE_URL is required when APP_ENV=production")
		}
		databaseURL = developmentDatabaseURL
	}

	cookieSecure := env == "production"
	if raw := os.Getenv("COOKIE_SECURE"); raw != "" {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			return Config{}, fmt.Errorf("parse COOKIE_SECURE: %w", err)
		}
		cookieSecure = parsed
	}

	cfg := Config{
		Addr:         envOrDefault("API_ADDR", ":8080"),
		Env:          env,
		DatabaseURL:  databaseURL,
		CookieSecure: cookieSecure,
	}

	if err := cfg.LogLevel.UnmarshalText([]byte(envOrDefault("LOG_LEVEL", "info"))); err != nil {
		return Config{}, fmt.Errorf("parse LOG_LEVEL: %w", err)
	}

	return cfg, nil
}

func envOrDefault(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
