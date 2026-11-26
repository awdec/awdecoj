// Command testset-archive writes pending legacy test cases to private object storage.
package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/awdec/modern-oj/apps/api/internal/config"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/testset"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintf(os.Stderr, "testset-archive: %v\n", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}
	objectConfig, err := objstore.ConfigFromEnv()
	if err != nil {
		return fmt.Errorf("load object storage config: %w", err)
	}
	objects, err := objstore.New(objectConfig)
	if err != nil {
		return fmt.Errorf("open object storage: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	defer pool.Close()
	if err := pool.Ping(ctx); err != nil {
		return fmt.Errorf("ping database: %w", err)
	}
	result, err := testset.ArchiveLegacy(ctx, pool, objects)
	if err != nil {
		return err
	}
	fmt.Printf("archived %d test sets (%d cases); remaining sets are already ready\n", result.TestSets, result.Cases)
	return nil
}
