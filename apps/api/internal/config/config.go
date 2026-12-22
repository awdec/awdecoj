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
	Addr                          string
	MetricsAddr                   string
	Env                           string
	LogLevel                      slog.Level
	DatabaseURL                   string
	RedisURL                      string
	CookieSecure                  bool
	SubmitIPLimit                 int
	SubmitSessionLimit            int
	SubmitMaxInFlight             int
	SubmitDailyQuota              int
	SubmitDailyQuotaProblemSetter int
	SubmitDailyQuotaAdmin         int
	SampleIPLimit                 int
	SampleSessionLimit            int
	AuthIPLimit                   int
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
		if env == "production" && !parsed {
			return Config{}, fmt.Errorf("COOKIE_SECURE cannot be false when APP_ENV=production")
		}
		cookieSecure = parsed
	}

	submitIPLimit, err := intEnv("SUBMIT_RATE_IP_PER_MIN", 30, 0, 10000)
	if err != nil {
		return Config{}, err
	}
	submitSessionLimit, err := intEnv("SUBMIT_RATE_SESSION_PER_MIN", 10, 0, 10000)
	if err != nil {
		return Config{}, err
	}
	submitMaxInFlight, err := intEnv("SUBMIT_MAX_IN_FLIGHT", 3, 0, 10000)
	if err != nil {
		return Config{}, err
	}
	submitDailyQuota, err := intEnv("SUBMIT_DAILY_QUOTA", 200, 0, 1000000)
	if err != nil {
		return Config{}, err
	}
	setterDailyQuotaDefault := 0
	if submitDailyQuota > 0 {
		setterDailyQuotaDefault = max(500, submitDailyQuota)
	}
	submitDailyQuotaProblemSetter, err := intEnv("SUBMIT_DAILY_QUOTA_PROBLEM_SETTER", setterDailyQuotaDefault, 0, 1000000)
	if err != nil {
		return Config{}, err
	}
	adminDailyQuotaDefault := 0
	if submitDailyQuota > 0 {
		adminDailyQuotaDefault = max(2000, submitDailyQuotaProblemSetter)
	}
	submitDailyQuotaAdmin, err := intEnv("SUBMIT_DAILY_QUOTA_ADMIN", adminDailyQuotaDefault, 0, 1000000)
	if err != nil {
		return Config{}, err
	}
	sampleIPLimit, err := intEnv("SAMPLE_RATE_IP_PER_MIN", 15, 0, 10000)
	if err != nil {
		return Config{}, err
	}
	sampleSessionLimit, err := intEnv("SAMPLE_RATE_SESSION_PER_MIN", 5, 0, 10000)
	if err != nil {
		return Config{}, err
	}
	authIPLimit, err := intEnv("AUTH_RATE_IP_PER_MIN", 10, 0, 10000)
	if err != nil {
		return Config{}, err
	}

	cfg := Config{
		Addr:                          envOrDefault("API_ADDR", "127.0.0.1:8080"),
		MetricsAddr:                   os.Getenv("API_METRICS_ADDR"),
		Env:                           env,
		DatabaseURL:                   databaseURL,
		RedisURL:                      os.Getenv("REDIS_URL"),
		CookieSecure:                  cookieSecure,
		SubmitIPLimit:                 submitIPLimit,
		SubmitSessionLimit:            submitSessionLimit,
		SubmitMaxInFlight:             submitMaxInFlight,
		SubmitDailyQuota:              submitDailyQuota,
		SubmitDailyQuotaProblemSetter: submitDailyQuotaProblemSetter,
		SubmitDailyQuotaAdmin:         submitDailyQuotaAdmin,
		SampleIPLimit:                 sampleIPLimit,
		SampleSessionLimit:            sampleSessionLimit,
		AuthIPLimit:                   authIPLimit,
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

func intEnv(key string, fallback, minValue, maxValue int) (int, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < minValue || value > maxValue {
		return 0, fmt.Errorf("%s must be between %d and %d", key, minValue, maxValue)
	}
	return value, nil
}
