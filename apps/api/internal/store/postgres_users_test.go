package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/url"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
)

func setupIsolatedPostgresStore(t *testing.T) *Postgres {
	t.Helper()

	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL auth/admin transaction tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var suffixBytes [6]byte
	if _, err := rand.Read(suffixBytes[:]); err != nil {
		t.Fatalf("generate schema suffix: %v", err)
	}
	schemaName := "api_it_" + hex.EncodeToString(suffixBytes[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatalf("connect root database: %v", err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schemaName); err != nil {
		rootPool.Close()
		t.Fatalf("create schema %s: %v", schemaName, err)
	}

	parsed, err := url.Parse(baseURL)
	if err != nil {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("parse TEST_DATABASE_URL: %v", err)
	}
	q := parsed.Query()
	q.Set("search_path", schemaName)
	parsed.RawQuery = q.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("open sql.DB: %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		_ = sqlDB.Close()
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("apply migrations: %v", err)
	}
	_ = sqlDB.Close()

	pgStore, err := NewPostgres(ctx, scopedURL)
	if err != nil {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("NewPostgres: %v", err)
	}

	t.Cleanup(func() {
		pgStore.Close()
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
	})
	return pgStore
}

func TestPostgresRegisterUserAtomicInviteAndConcurrency(t *testing.T) {
	pg := setupIsolatedPostgresStore(t)
	ctx := context.Background()

	inv, err := pg.CreateInvitation(ctx, CreateInvitationParams{
		Code:    "CONCURRENT1",
		Note:    "single-use concurrency test",
		MaxUses: 1,
	})
	if err != nil {
		t.Fatalf("CreateInvitation: %v", err)
	}

	// Duplicate username on second invite must fail with ErrUsernameTaken and
	// roll back the invitation consumption in the same transaction.
	inv2, err := pg.CreateInvitation(ctx, CreateInvitationParams{
		Code:    "ATOMICROLLBACK",
		Note:    "rollback test",
		MaxUses: 1,
	})
	if err != nil {
		t.Fatalf("CreateInvitation 2: %v", err)
	}

	// Concurrent registration racing on a single-use invite must succeed once.
	const workers = 8
	var wg sync.WaitGroup
	errs := make(chan error, workers)
	for i := range workers {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			_, err := pg.RegisterUser(ctx, RegisterUserParams{
				InviteCode:   inv.Code,
				Username:     "racer_" + string(rune('a'+idx)),
				DisplayName:  "Racer",
				PasswordHash: "hash",
			})
			errs <- err
		}(i)
	}
	wg.Wait()
	close(errs)

	successes := 0
	for err := range errs {
		switch {
		case err == nil:
			successes++
		case errors.Is(err, ErrInvitationUnavailable):
		default:
			t.Fatalf("unexpected concurrent register error: %v", err)
		}
	}
	if successes != 1 {
		t.Fatalf("concurrent successes = %d, want 1", successes)
	}

	// Duplicate username must fail with ErrUsernameTaken and leave inv2 untouched.
	if _, err := pg.RegisterUser(ctx, RegisterUserParams{
		InviteCode:   inv2.Code,
		Username:     "admin", // built-in admin from migration 00006
		DisplayName:  "Dup",
		PasswordHash: "hash",
	}); !errors.Is(err, ErrUsernameTaken) {
		t.Fatalf("duplicate username err = %v, want ErrUsernameTaken", err)
	}
	afterInv2, err := pg.GetInvitationByID(ctx, inv2.ID)
	if err != nil {
		t.Fatalf("GetInvitationByID: %v", err)
	}
	if afterInv2.UsedCount != 0 {
		t.Fatalf("inv2.UsedCount = %d, want 0 after rolled-back duplicate username", afterInv2.UsedCount)
	}
}

func TestPostgresAdminUpdateUserLastAdminAndSessionRevocation(t *testing.T) {
	pg := setupIsolatedPostgresStore(t)
	ctx := context.Background()
	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")

	if err := pg.UpdateUserStatus(ctx, adminID, "ACTIVE"); err != nil {
		t.Fatalf("activate built-in admin: %v", err)
	}

	// Cannot disable or demote the sole active admin.
	disabled := "DISABLED"
	if _, err := pg.AdminUpdateUser(ctx, AdminUpdateUserParams{
		ID:     adminID,
		Status: &disabled,
	}); !errors.Is(err, ErrLastAdmin) {
		t.Fatalf("disable last admin err = %v, want ErrLastAdmin", err)
	}
	nonAdminRoles := []string{"user"}
	if _, err := pg.AdminUpdateUser(ctx, AdminUpdateUserParams{
		ID:    adminID,
		Roles: &nonAdminRoles,
	}); !errors.Is(err, ErrLastAdmin) {
		t.Fatalf("demote last admin err = %v, want ErrLastAdmin", err)
	}

	// Create a second user with a session, disable them, and verify session revocation.
	inv, err := pg.CreateInvitation(ctx, CreateInvitationParams{Code: "STUDENT1", MaxUses: 1})
	if err != nil {
		t.Fatal(err)
	}
	student, err := pg.RegisterUser(ctx, RegisterUserParams{
		InviteCode:   inv.Code,
		Username:     "student_pg",
		DisplayName:  "Student",
		PasswordHash: "hash",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pg.CreateSession(ctx, CreateSessionParams{
		UserID:    student.ID,
		TokenHash: "hash-pg-test",
		ExpiresAt: time.Now().Add(time.Hour),
	}); err != nil {
		t.Fatal(err)
	}

	if _, err := pg.AdminUpdateUser(ctx, AdminUpdateUserParams{
		ID:     student.ID,
		Status: &disabled,
	}); err != nil {
		t.Fatalf("disable student: %v", err)
	}
	if _, err := pg.GetSessionByTokenHash(ctx, "hash-pg-test"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("student session after disable err = %v, want ErrNotFound", err)
	}
}

func TestPostgresUpdateUserProfileRevokesOtherSessions(t *testing.T) {
	pg := setupIsolatedPostgresStore(t)
	ctx := context.Background()

	inv, err := pg.CreateInvitation(ctx, CreateInvitationParams{Code: "PROFILE1", MaxUses: 2})
	if err != nil {
		t.Fatal(err)
	}
	otherEmail := "taken@example.com"
	if _, err := pg.RegisterUser(ctx, RegisterUserParams{
		InviteCode:   inv.Code,
		Username:     "other_pg",
		Email:        &otherEmail,
		DisplayName:  "Other",
		PasswordHash: "hash",
	}); err != nil {
		t.Fatal(err)
	}
	u, err := pg.RegisterUser(ctx, RegisterUserParams{
		InviteCode:   inv.Code,
		Username:     "alice_pg",
		DisplayName:  "Alice",
		PasswordHash: "old-hash",
	})
	if err != nil {
		t.Fatal(err)
	}

	s1, err := pg.CreateSession(ctx, CreateSessionParams{
		UserID:    u.ID,
		TokenHash: "alice-sess-1",
		ExpiresAt: time.Now().Add(time.Hour),
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pg.CreateSession(ctx, CreateSessionParams{
		UserID:    u.ID,
		TokenHash: "alice-sess-2",
		ExpiresAt: time.Now().Add(time.Hour),
	}); err != nil {
		t.Fatal(err)
	}

	// Conflicting email + password change must roll back without updating password or revoking sessions.
	newHash := "new-hash"
	if _, err := pg.UpdateUserProfile(ctx, UpdateUserProfileParams{
		ID:            u.ID,
		DisplayName:   "Mutated",
		Email:         &otherEmail,
		PasswordHash:  &newHash,
		KeepSessionID: &s1.ID,
	}); !errors.Is(err, ErrEmailTaken) {
		t.Fatalf("conflicting email err = %v, want ErrEmailTaken", err)
	}
	if _, err := pg.GetSessionByTokenHash(ctx, "alice-sess-2"); err != nil {
		t.Fatalf("alice-sess-2 should still be active after rolled-back update: %v", err)
	}

	// Valid update writes password and revokes alice-sess-2 while keeping alice-sess-1.
	updated, err := pg.UpdateUserProfile(ctx, UpdateUserProfileParams{
		ID:            u.ID,
		DisplayName:   "Alice Updated",
		Bio:           "Bio",
		PasswordHash:  &newHash,
		KeepSessionID: &s1.ID,
	})
	if err != nil {
		t.Fatalf("UpdateUserProfile: %v", err)
	}
	if updated.PasswordHash != newHash || updated.DisplayName != "Alice Updated" {
		t.Fatalf("unexpected updated user: %+v", updated)
	}
	if _, err := pg.GetSessionByTokenHash(ctx, "alice-sess-1"); err != nil {
		t.Fatalf("kept session alice-sess-1 failed: %v", err)
	}
	if _, err := pg.GetSessionByTokenHash(ctx, "alice-sess-2"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("other session alice-sess-2 err = %v, want ErrNotFound", err)
	}
}

func TestPostgresMigration00006LegacyArchivalAndRollback(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run migration 00006 rollback drill")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var suffixBytes [6]byte
	if _, err := rand.Read(suffixBytes[:]); err != nil {
		t.Fatal(err)
	}
	schemaName := "mig_v6_" + hex.EncodeToString(suffixBytes[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatalf("connect root database: %v", err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schemaName); err != nil {
		rootPool.Close()
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
	})

	parsed, err := url.Parse(baseURL)
	if err != nil {
		t.Fatal(err)
	}
	q := parsed.Query()
	q.Set("search_path", schemaName)
	parsed.RawQuery = q.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()

	// Apply full schema, roll back 00006 -> 00005, seed pre-V0.3 anonymous rows, then re-apply 00006.
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("initial Up: %v", err)
	}
	if err := migrations.DownTo(sqlDB, 5); err != nil {
		t.Fatalf("DownTo(5): %v", err)
	}

	scopedPool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer scopedPool.Close()

	var subID, sampleID uuid.UUID
	if err := scopedPool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, language, source_code, session_token_hash, status, total_count)
		VALUES (1, 'python3', 'print(3)', 'legacy-sess', 'FINISHED', 1)
		RETURNING id
	`).Scan(&subID); err != nil {
		t.Fatalf("insert v5 submission: %v", err)
	}
	if err := scopedPool.QueryRow(ctx, `
		INSERT INTO sample_runs (problem_id, session_token_hash, language, source_code, status)
		VALUES (1, 'legacy-sess', 'python3', 'print(3)', 'FINISHED')
		RETURNING id
	`).Scan(&sampleID); err != nil {
		t.Fatalf("insert v5 sample_run: %v", err)
	}

	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("re-apply Up to 6: %v", err)
	}

	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	var gotSubUser, gotSampleUser uuid.UUID
	var subLegacy, sampleLegacy bool
	if err := scopedPool.QueryRow(ctx, `SELECT user_id, is_legacy_anon FROM submissions WHERE id = $1`, subID).Scan(&gotSubUser, &subLegacy); err != nil {
		t.Fatalf("query archived submission: %v", err)
	}
	if err := scopedPool.QueryRow(ctx, `SELECT user_id, is_legacy_anon FROM sample_runs WHERE id = $1`, sampleID).Scan(&gotSampleUser, &sampleLegacy); err != nil {
		t.Fatalf("query archived sample_run: %v", err)
	}
	if gotSubUser != adminID || !subLegacy || gotSampleUser != adminID || !sampleLegacy {
		t.Fatalf("archival mismatch: sub=(%s,%v) sample=(%s,%v)", gotSubUser, subLegacy, gotSampleUser, sampleLegacy)
	}

	// Verify DownTo(5) -> Up(6) again cleanly.
	if err := migrations.DownTo(sqlDB, 5); err != nil {
		t.Fatalf("second DownTo(5): %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("second Up(6): %v", err)
	}
}
