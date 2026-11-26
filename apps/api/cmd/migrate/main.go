// Command migrate applies goose migrations and optional demo seed data.
package main

import (
	"context"
	"database/sql"
	"flag"
	"fmt"
	"os"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/apps/api/internal/config"
	"github.com/awdec/modern-oj/db/migrations"
)

func main() {
	statusOnly := flag.Bool("status", false, "print migration status instead of applying migrations")
	initRoles := flag.Bool("init-roles", false, "provision oj_migrator, oj_app, and oj_worker PostgreSQL roles")
	flag.Parse()

	if err := run(*statusOnly, *initRoles); err != nil {
		fmt.Fprintf(os.Stderr, "migrate: %v\n", err)
		os.Exit(1)
	}
}

func run(statusOnly, initRoles bool) error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}

	dsn := cfg.DatabaseURL
	if initRoles {
		if adminDSN := os.Getenv("ADMIN_DATABASE_URL"); adminDSN != "" {
			dsn = adminDSN
		}
	}

	db, err := sql.Open("pgx", dsn)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer db.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := db.PingContext(ctx); err != nil {
		return fmt.Errorf("ping database: %w", err)
	}

	if initRoles {
		return migrations.ProvisionRoles(ctx, db, migrations.RoleProvisionOptions{
			AppEnv:           cfg.Env,
			MigratorPassword: os.Getenv("OJ_MIGRATOR_PASSWORD"),
			AppPassword:      os.Getenv("OJ_APP_PASSWORD"),
			WorkerPassword:   os.Getenv("OJ_WORKER_PASSWORD"),
		})
	}
	if statusOnly {
		return migrations.Status(db)
	}
	return migrations.Up(db)
}
