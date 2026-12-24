package store_test

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/db/migrations"
)

func TestProvisionRolesRejectsWeakProductionSecrets(t *testing.T) {
	ctx := context.Background()
	err := migrations.ProvisionRoles(ctx, nil, migrations.RoleProvisionOptions{
		AppEnv:           "production",
		MigratorPassword: "",
		AppPassword:      "secret123456",
		WorkerPassword:   "secret123456",
	})
	if err == nil {
		t.Fatal("expected error for empty production OJ_MIGRATOR_PASSWORD")
	}

	err = migrations.ProvisionRoles(ctx, nil, migrations.RoleProvisionOptions{
		AppEnv:           "production",
		MigratorPassword: migrations.DevMigratorPassword,
		AppPassword:      "custom_app_secret",
		WorkerPassword:   "custom_worker_secret",
	})
	if err == nil {
		t.Fatal("expected error when production uses development default password")
	}
}

// TestPostgresAppRoleLeastPrivilege verifies oj_app runtime privileges in an isolated schema.
// Note: ProvisionRoles updates cluster-wide role passwords to development defaults; only run
// against disposable clusters, or run `make dev-restart` afterward if executed against oj_dev.
func TestPostgresAppRoleLeastPrivilege(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL least-privilege tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var suffixBytes [6]byte
	if _, err := rand.Read(suffixBytes[:]); err != nil {
		t.Fatalf("generate schema suffix: %v", err)
	}
	schemaName := "api_lp_" + hex.EncodeToString(suffixBytes[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatalf("connect root database: %v", err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_, _ = rootPool.Exec(cleanupCtx, "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
	})

	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schemaName); err != nil {
		t.Fatalf("create isolated schema %s: %v", schemaName, err)
	}

	parsed, err := url.Parse(baseURL)
	if err != nil {
		t.Fatalf("parse TEST_DATABASE_URL: %v", err)
	}
	query := parsed.Query()
	query.Set("search_path", schemaName)
	parsed.RawQuery = query.Encode()
	scopedAdminURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedAdminURL)
	if err != nil {
		t.Fatalf("open sql.DB: %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		_ = sqlDB.Close()
		t.Fatalf("apply migrations: %v", err)
	}
	if err := migrations.ProvisionRoles(ctx, sqlDB, migrations.RoleProvisionOptions{
		AppEnv:     "development",
		SchemaName: schemaName,
	}); err != nil {
		_ = sqlDB.Close()
		t.Fatalf("provision roles: %v", err)
	}
	defer sqlDB.Close()
	// 模拟旧库由管理员建表后，启动流程切换到迁移角色执行 DDL。
	tx, err := sqlDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "SET LOCAL ROLE oj_migrator"); err != nil {
		t.Fatalf("switch to migrator: %v", err)
	}
	if _, err := tx.ExecContext(ctx, "ALTER TABLE users ADD COLUMN migration_probe smallint NOT NULL DEFAULT 0"); err != nil {
		t.Fatalf("alter legacy users as migrator: %v", err)
	}
	if _, err := tx.ExecContext(ctx, "ALTER TABLE submissions ADD COLUMN migration_probe smallint"); err != nil {
		t.Fatalf("alter legacy submissions as migrator: %v", err)
	}
	if err := tx.Rollback(); err != nil {
		t.Fatal(err)
	}

	appURL := roleURLForTest(t, scopedAdminURL, "TEST_APP_DATABASE_URL", "oj_app", migrations.DevAppPassword, schemaName)
	appStore, err := store.NewPostgres(ctx, appURL)
	if err != nil {
		t.Fatalf("open store as oj_app: %v", err)
	}
	defer appStore.Close()

	appPool, err := pgxpool.New(ctx, appURL)
	if err != nil {
		t.Fatalf("open pgxpool as oj_app: %v", err)
	}
	defer appPool.Close()

	var currentUser, sessionUser string
	if err := appPool.QueryRow(ctx, "SELECT current_user, session_user").Scan(&currentUser, &sessionUser); err != nil {
		t.Fatalf("inspect app role identity: %v", err)
	}
	if currentUser != "oj_app" || sessionUser != "oj_app" {
		t.Fatalf("connected identity = (%q, %q), want (oj_app, oj_app)", currentUser, sessionUser)
	}

	// API runtime reads & DML succeed as oj_app.
	problem, err := appStore.GetProblem(ctx, "a-plus-b")
	if err != nil {
		t.Fatalf("GetProblem as oj_app: %v", err)
	}
	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	sub, err := appStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID:   problem.ID,
		Language:    "cpp20",
		SourceCode:  "int main(){return 0;}",
		UserID:      adminID,
		MaxInFlight: 10,
		DailyQuota:  100,
	})
	if err != nil {
		t.Fatalf("CreateSubmissionForUser as oj_app: %v", err)
	}
	if sub.ID == uuid.Nil {
		t.Fatal("expected non-nil submission ID")
	}
	if sub.Username != "admin" {
		t.Fatalf("created submission username = %q, want admin", sub.Username)
	}
	detail, err := appStore.GetSubmissionByID(ctx, sub.ID)
	if err != nil {
		t.Fatalf("GetSubmissionByID as oj_app: %v", err)
	}
	if detail.Username != "admin" {
		t.Fatalf("detail username = %q, want admin", detail.Username)
	}
	ownDetail, err := appStore.GetSubmissionForUser(ctx, sub.ID, adminID)
	if err != nil {
		t.Fatalf("GetSubmissionForUser as oj_app: %v", err)
	}
	if ownDetail.Username != "admin" {
		t.Fatalf("owner detail username = %q, want admin", ownDetail.Username)
	}
	checkIn, err := appStore.CreateDailyCheckIn(ctx, store.CreateDailyCheckInParams{
		UserID:      adminID,
		CheckInDate: "2026-12-24",
		CheckedAt:   time.Now().UTC(),
		Fortune:     "吉",
		Quote:       store.CheckInQuote{ID: "least-privilege", Content: "语录", Source: "作者"},
	})
	if err != nil {
		t.Fatalf("CreateDailyCheckIn as oj_app: %v", err)
	}
	if checkIn.TotalDays != 1 || checkIn.Today == nil {
		t.Fatalf("CreateDailyCheckIn status = %+v", checkIn)
	}
	if _, err := appStore.GetDailyCheckIn(ctx, adminID, "2026-12-24"); err != nil {
		t.Fatalf("GetDailyCheckIn as oj_app: %v", err)
	}
	list, err := appStore.ListAllSubmissions(ctx, store.ListSubmissionsParams{Username: "admin", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListAllSubmissions as oj_app: %v", err)
	}
	if len(list.Items) != 1 || list.Items[0].Username != "admin" || list.Total != 1 {
		t.Fatalf("filtered submissions = %+v, want one admin item", list)
	}
	const legacySessionHash = "legacy-least-privilege"
	if _, err := appStore.CreateSession(ctx, store.CreateSessionParams{
		UserID:    adminID,
		TokenHash: legacySessionHash,
		ExpiresAt: time.Now().Add(time.Hour),
	}); err != nil {
		t.Fatalf("CreateSession as oj_app: %v", err)
	}
	legacySubmission, err := appStore.CreateSubmission(ctx, store.CreateSubmissionParams{
		ProblemID:        problem.ID,
		Language:         "cpp20",
		SourceCode:       "int main(){return 0;}",
		SessionTokenHash: legacySessionHash,
	})
	if err != nil {
		t.Fatalf("CreateSubmission as oj_app: %v", err)
	}
	if legacySubmission.Username != "admin" {
		t.Fatalf("legacy created username = %q, want admin", legacySubmission.Username)
	}

	// DDL and destructive deletes must be rejected by PostgreSQL (42501).
	forbiddenQueries := []struct {
		name string
		sql  string
	}{
		{name: "create table ddl", sql: "CREATE TABLE api_forbidden (id int)"},
		{name: "alter users", sql: "ALTER TABLE users ADD COLUMN forbidden int"},
		{name: "delete audit_logs", sql: "DELETE FROM audit_logs"},
		{name: "delete users", sql: "DELETE FROM users"},
		{name: "delete user_sessions", sql: "DELETE FROM user_sessions"},
		{name: "delete submissions", sql: "DELETE FROM submissions"},
		{name: "delete daily check-ins", sql: "DELETE FROM daily_check_ins"},
		{name: "update daily check-ins", sql: "UPDATE daily_check_ins SET fortune = '大吉'"},
		{name: "drop problems", sql: "DROP TABLE problems"},
	}
	for _, tc := range forbiddenQueries {
		_, execErr := appPool.Exec(ctx, tc.sql)
		assertPgPrivilegeDenied(t, tc.name, execErr)
	}
}

func roleURLForTest(t *testing.T, baseScopedURL, overrideEnv, username, password, schemaName string) string {
	t.Helper()
	if override := os.Getenv(overrideEnv); override != "" {
		parsed, err := url.Parse(override)
		if err != nil {
			t.Fatalf("parse %s: %v", overrideEnv, err)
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
	parsed.User = url.UserPassword(username, password)
	return parsed.String()
}

func assertPgPrivilegeDenied(t *testing.T, op string, err error) {
	t.Helper()
	if err == nil {
		t.Fatalf("%s unexpectedly succeeded; expected SQLSTATE 42501", op)
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "42501" {
		t.Fatalf("%s returned err = %v, want SQLSTATE 42501 (insufficient_privilege)", op, err)
	}
}
