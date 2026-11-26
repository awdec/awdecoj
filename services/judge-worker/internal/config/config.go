// Package config loads Judge Worker configuration from the environment.
package config

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

const developmentDatabaseURL = "postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable"

// Config is the Judge Worker runtime configuration.
type Config struct {
	WorkerID             string
	MetricsAddr          string
	DatabaseURL          string
	RedisURL             string
	JudgeURL             string
	JudgeToken           string
	PollInterval         time.Duration
	LeaseSeconds         int32
	MaxAttempts          int32
	TestSetCacheDir      string
	TestSetCacheMaxBytes int64
}

// Load reads configuration from environment variables.
func Load() (Config, error) {
	pollInterval := 250 * time.Millisecond
	if raw := os.Getenv("WORKER_POLL_INTERVAL"); raw != "" {
		parsed, err := time.ParseDuration(raw)
		if err != nil {
			return Config{}, fmt.Errorf("parse WORKER_POLL_INTERVAL: %w", err)
		}
		if parsed <= 0 {
			return Config{}, fmt.Errorf("WORKER_POLL_INTERVAL must be positive, got %s", parsed)
		}
		pollInterval = parsed
	}

	leaseSeconds, err := intEnv("WORKER_LEASE_SECONDS", 60, 10, 3600)
	if err != nil {
		return Config{}, err
	}
	maxAttempts, err := intEnv("WORKER_MAX_ATTEMPTS", 3, 1, 3)
	if err != nil {
		return Config{}, err
	}
	cacheMaxBytes, err := int64Env("WORKER_TESTSET_CACHE_MAX_BYTES", 1<<30, 1, 1<<40)
	if err != nil {
		return Config{}, err
	}

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		databaseURL = developmentDatabaseURL
	}

	return Config{
		WorkerID:             envOrDefault("WORKER_ID", "worker-1"),
		MetricsAddr:          os.Getenv("WORKER_METRICS_ADDR"),
		DatabaseURL:          databaseURL,
		RedisURL:             os.Getenv("REDIS_URL"),
		JudgeURL:             envOrDefault("JUDGE_URL", "http://127.0.0.1:5050"),
		JudgeToken:           os.Getenv("JUDGE_TOKEN"),
		PollInterval:         pollInterval,
		LeaseSeconds:         int32(leaseSeconds),
		MaxAttempts:          int32(maxAttempts),
		TestSetCacheDir:      envOrDefault("WORKER_TESTSET_CACHE_DIR", ".data/testset-cache"),
		TestSetCacheMaxBytes: cacheMaxBytes,
	}, nil
}

func envOrDefault(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func int64Env(key string, fallback, minValue, maxValue int64) (int64, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || value < minValue || value > maxValue {
		return 0, fmt.Errorf("%s must be between %d and %d", key, minValue, maxValue)
	}
	return value, nil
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
