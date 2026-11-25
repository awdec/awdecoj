// Package config loads Judge Worker configuration from the environment.
package config

import (
	"fmt"
	"os"
	"time"
)

// Config is the Judge Worker runtime configuration.
type Config struct {
	WorkerID     string
	DatabaseURL  string
	JudgeURL     string
	PollInterval time.Duration
}

// Load reads configuration from environment variables.
func Load() (Config, error) {
	pollInterval := time.Second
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

	return Config{
		WorkerID:     envOrDefault("WORKER_ID", "worker-1"),
		DatabaseURL:  os.Getenv("DATABASE_URL"),
		JudgeURL:     envOrDefault("JUDGE_URL", "http://127.0.0.1:5050"),
		PollInterval: pollInterval,
	}, nil
}

func envOrDefault(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
