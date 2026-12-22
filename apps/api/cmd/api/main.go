// Command api starts the public HTTP API. It never compiles or runs user code.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/awdec/modern-oj/apps/api/internal/config"
	"github.com/awdec/modern-oj/apps/api/internal/httpserver"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/redisclient"
	"github.com/awdec/modern-oj/internal/version"
)

func main() {
	if err := run(); err != nil {
		slog.Error("api exited with error", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: cfg.LogLevel})).
		With("service", version.API, "env", cfg.Env, "version", version.Version)
	slog.SetDefault(logger)

	startupCtx, cancelStartup := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelStartup()

	dataStore, err := store.NewPostgres(startupCtx, cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	defer dataStore.Close()
	logger.Info("database connected")

	objectConfig, err := objstore.ConfigFromEnv()
	if err != nil {
		return fmt.Errorf("load object storage config: %w", err)
	}
	objects, err := objstore.New(objectConfig)
	if err != nil {
		return fmt.Errorf("open object storage: %w", err)
	}
	dataStore.SetObjectStore(objects)

	var redisClient *redisclient.Client
	if cfg.RedisURL != "" {
		rc, redisErr := redisclient.New(cfg.RedisURL)
		if redisErr != nil {
			return fmt.Errorf("parse REDIS_URL: %w", redisErr)
		}
		redisClient = rc
		logger.Info("redis configured", "addr", rc.Addr())
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if redisClient != nil {
		relay := store.NewOutboxRelay(dataStore, redisClient, logger)
		dataStore.SetOutboxRelay(relay)
		go relay.Run(ctx)
	}

	apiServer := httpserver.NewServer(httpserver.Options{
		Objects:                       objects,
		Logger:                        logger,
		Version:                       version.Version,
		Store:                         dataStore,
		Redis:                         redisClient,
		Sessions:                      session.New(cfg.CookieSecure),
		CookieSecure:                  cfg.CookieSecure,
		SubmitIPLimit:                 cfg.SubmitIPLimit,
		SubmitSessionLimit:            cfg.SubmitSessionLimit,
		SubmitMaxInFlight:             cfg.SubmitMaxInFlight,
		SubmitDailyQuota:              cfg.SubmitDailyQuota,
		SubmitDailyQuotaProblemSetter: cfg.SubmitDailyQuotaProblemSetter,
		SubmitDailyQuotaAdmin:         cfg.SubmitDailyQuotaAdmin,
		SampleIPLimit:                 cfg.SampleIPLimit,
		SampleSessionLimit:            cfg.SampleSessionLimit,
		AuthIPLimit:                   cfg.AuthIPLimit,
	})
	handler := apiServer.Handler()

	var metricsServer *http.Server
	if cfg.MetricsAddr != "" {
		mux := http.NewServeMux()
		mux.HandleFunc("GET /metrics", apiServer.MetricsHandler())
		metricsServer = &http.Server{
			Addr:              cfg.MetricsAddr,
			Handler:           mux,
			ReadHeaderTimeout: 5 * time.Second,
			WriteTimeout:      10 * time.Second,
		}
		go func() {
			logger.Info("api metrics listening", "addr", cfg.MetricsAddr)
			if mErr := metricsServer.ListenAndServe(); mErr != nil && !errors.Is(mErr, http.ErrServerClosed) {
				logger.Error("api metrics server failed", "error", mErr)
			}
		}()
	}

	server := &http.Server{
		Addr:              cfg.Addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       20 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	serveErr := make(chan error, 1)
	go func() {
		logger.Info("api listening", "addr", cfg.Addr)
		serveErr <- server.ListenAndServe()
	}()

	select {
	case err := <-serveErr:
		if !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("serve: %w", err)
		}
	case <-ctx.Done():
		logger.Info("shutdown signal received")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if metricsServer != nil {
		_ = metricsServer.Shutdown(shutdownCtx)
	}
	if err := server.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("graceful shutdown: %w", err)
	}

	logger.Info("api stopped")
	return nil
}
