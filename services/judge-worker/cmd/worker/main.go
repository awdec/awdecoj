// Command worker is the standalone Judge Worker.
//
// D0 only establishes the process skeleton and configuration. Real task
// claiming, go-judge execution and verdict persistence arrive in D3.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/awdec/modern-oj/internal/version"
	"github.com/awdec/modern-oj/services/judge-worker/internal/config"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("load worker config", "error", err)
		os.Exit(1)
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).
		With("service", version.Worker, "worker_id", cfg.WorkerID)
	slog.SetDefault(logger)

	if cfg.DatabaseURL == "" {
		logger.Warn("DATABASE_URL is not set; no task claiming will be attempted")
	}

	logger.Info("judge worker starting",
		"judge_url", cfg.JudgeURL,
		"poll_interval", cfg.PollInterval.String(),
		"database_configured", cfg.DatabaseURL != "",
	)
	logger.Warn("judge pipeline is not implemented yet (D0 scaffold); D3 enables real judging")

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()

	logger.Info("judge worker stopped")
}
