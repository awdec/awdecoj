package store_test

import (
	"context"
	"database/sql"
	"errors"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
)

func TestWorkerRoleLeastPrivilege(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var schemaName string
	if err := env.adminPool.QueryRow(ctx, "SELECT current_schema()").Scan(&schemaName); err != nil {
		t.Fatalf("read current_schema: %v", err)
	}

	adminSQLDB, err := sql.Open("pgx", env.scopedURL)
	if err != nil {
		t.Fatalf("open admin sql.DB: %v", err)
	}
	if err := migrations.ProvisionRoles(ctx, adminSQLDB, migrations.RoleProvisionOptions{
		AppEnv:     "development",
		SchemaName: schemaName,
	}); err != nil {
		_ = adminSQLDB.Close()
		t.Fatalf("provision roles: %v", err)
	}
	_ = adminSQLDB.Close()

	workerURL := workerURLForTest(t, env.scopedURL, schemaName)
	workerPool, err := pgxpool.New(ctx, workerURL)
	if err != nil {
		t.Fatalf("connect pgxpool as oj_worker: %v", err)
	}
	defer workerPool.Close()

	workerStore, err := store.New(ctx, workerURL)
	if err != nil {
		t.Fatalf("create worker store as oj_worker: %v", err)
	}
	defer workerStore.Close()
	workerStore.SetWorkerID("worker-least-privilege")

	var currentUser, sessionUser string
	if err := workerPool.QueryRow(ctx, "SELECT current_user, session_user").Scan(&currentUser, &sessionUser); err != nil {
		t.Fatalf("query worker database identity: %v", err)
	}
	if currentUser != "oj_worker" || sessionUser != "oj_worker" {
		t.Fatalf("worker DB identity = (%q, %q), want (oj_worker, oj_worker)", currentUser, sessionUser)
	}

	forbiddenQueries := []struct {
		name string
		sql  string
	}{
		{name: "select users", sql: "SELECT count(*) FROM users"},
		{name: "select user_sessions", sql: "SELECT count(*) FROM user_sessions"},
		{name: "select user_roles", sql: "SELECT count(*) FROM user_roles"},
		{name: "select invitation_codes", sql: "SELECT count(*) FROM invitation_codes"},
		{name: "select audit_logs", sql: "SELECT count(*) FROM audit_logs"},
		{name: "select outbox_events", sql: "SELECT count(*) FROM outbox_events"},
		{name: "select problem_tags", sql: "SELECT count(*) FROM problem_tags"},
		{name: "select legacy test_cases", sql: "SELECT count(*) FROM test_cases"},
		{name: "select goose_db_version", sql: "SELECT count(*) FROM goose_db_version"},
		{name: "insert user", sql: "INSERT INTO users (username, display_name, password_hash) VALUES ('attacker', 'attacker', 'hash')"},
		{name: "insert problem", sql: "INSERT INTO problems (slug, title, difficulty, statement_md) VALUES ('evil', 'Evil', 'easy', 'body')"},
		{name: "update problem", sql: "UPDATE problems SET title = 'tampered' WHERE id = 1"},
		{name: "delete submission", sql: "DELETE FROM submissions"},
		{name: "create table ddl", sql: "CREATE TABLE worker_forbidden (id int)"},
	}
	for _, tc := range forbiddenQueries {
		_, execErr := workerPool.Exec(ctx, tc.sql)
		assertWorkerPrivilegeDenied(t, tc.name, execErr)
	}

	// Real judge-worker operations must succeed end-to-end as oj_worker.
	ts, err := workerStore.ActiveTestSet(ctx, 1)
	if err != nil {
		t.Fatalf("ActiveTestSet as oj_worker: %v", err)
	}
	if _, err := workerStore.TestSetManifests(ctx, ts.ID); err != nil {
		t.Fatalf("TestSetManifests as oj_worker: %v", err)
	}

	submissionID := insertPendingSubmission(t, ctx, env.adminPool, 1)
	claimed, err := workerStore.Claim(ctx, 60, 3)
	if err != nil || claimed == nil {
		t.Fatalf("Claim as oj_worker = (%+v, %v), want claimed submission", claimed, err)
	}
	if claimed.ID != submissionID {
		t.Fatalf("claimed ID = %s, want %s", claimed.ID, submissionID)
	}

	updated, err := workerStore.UpdateStage(ctx, claimed.ID, claimed.ClaimToken, "RUNNING", 1)
	if err != nil || !updated {
		t.Fatalf("UpdateStage as oj_worker = (%v, %v), want (true, nil)", updated, err)
	}
	extended, err := workerStore.ExtendLease(ctx, claimed.ID, claimed.ClaimToken, 60)
	if err != nil || !extended {
		t.Fatalf("ExtendLease as oj_worker = (%v, %v), want (true, nil)", extended, err)
	}

	timeMs := int32(5)
	memoryKb := int32(512)
	finished, err := workerStore.Finish(ctx, store.FinishParams{
		ID:          claimed.ID,
		ClaimToken:  claimed.ClaimToken,
		Verdict:     "AC",
		PassedCount: int32ptr(1),
		TotalCount:  1,
		TimeMs:      &timeMs,
		MemoryKb:    &memoryKb,
		TestResults: []store.TestResult{
			{Ordinal: 1, IsSample: true, Verdict: "AC", TimeMs: 5, MemoryKb: 512},
		},
	})
	if err != nil || !finished {
		t.Fatalf("Finish as oj_worker = (%v, %v), want (true, nil)", finished, err)
	}

	if _, err := workerStore.CountByStatus(ctx); err != nil {
		t.Fatalf("CountByStatus as oj_worker: %v", err)
	}
}

func workerURLForTest(t *testing.T, baseScopedURL, schemaName string) string {
	t.Helper()
	if override := os.Getenv("TEST_WORKER_DATABASE_URL"); override != "" {
		parsed, err := url.Parse(override)
		if err != nil {
			t.Fatalf("parse TEST_WORKER_DATABASE_URL: %v", err)
		}
		query := parsed.Query()
		query.Set("search_path", schemaName)
		parsed.RawQuery = query.Encode()
		return parsed.String()
	}
	parsed, err := url.Parse(baseScopedURL)
	if err != nil {
		t.Fatalf("parse baseScopedURL: %v", err)
	}
	parsed.User = url.UserPassword("oj_worker", migrations.DevWorkerPassword)
	return parsed.String()
}

func assertWorkerPrivilegeDenied(t *testing.T, op string, err error) {
	t.Helper()
	if err == nil {
		t.Fatalf("%s unexpectedly succeeded as oj_worker; expected SQLSTATE 42501", op)
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "42501" {
		t.Fatalf("%s returned err = %v, want SQLSTATE 42501 (insufficient_privilege)", op, err)
	}
}
