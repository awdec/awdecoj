// Package config loads API configuration from the environment.
package config

import (
	"fmt"
	"log/slog"
	"os"
)

// Config is the API runtime configuration.
type Config struct {
	Addr     string
	Env      string
	LogLevel slog.Level
}

// Load reads configuration from environment variables and applies safe defaults.
func Load() (Config, error) {
	cfg := Config{
		Addr: envOrDefault("API_ADDR", ":8080"),
		Env:  envOrDefault("APP_ENV", "development"),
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
