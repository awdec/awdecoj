package store_test

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"fmt"
	"net/url"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
)

type isolatedEnv struct {
	scopedURL string
	adminPool *pgxpool.Pool
}

func setupIsolatedPostgres(t *testing.T) isolatedEnv {
	t.Helper()

	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL worker contention and fault-injection tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var suffixBytes [6]byte
	if _, err := rand.Read(suffixBytes[:]); err != nil {
		t.Fatalf("generate random schema suffix: %v", err)
	}
	schemaName := "worker_it_" + hex.EncodeToString(suffixBytes[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatalf("connect root database: %v", err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schemaName); err != nil {
		rootPool.Close()
		t.Fatalf("create isolated schema %s: %v", schemaName, err)
	}

	parsed, err := url.Parse(baseURL)
	if err != nil {
		rootPool.Close()
		t.Fatalf("parse TEST_DATABASE_URL: %v", err)
	}
	query := parsed.Query()
	query.Set("search_path", schemaName)
	parsed.RawQuery = query.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("open sql.DB for migrations: %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		_ = sqlDB.Close()
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("apply migrations in %s: %v", schemaName, err)
	}
	_ = sqlDB.Close()

	adminPool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("connect scoped admin pool: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `UPDATE test_sets SET status = 'READY', archive_sha256 = repeat('a', 64)`); err != nil {
		adminPool.Close()
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("mark test sets ready: %v", err)
	}

	var activeSchema string
	if err := adminPool.QueryRow(ctx, "SELECT current_schema()").Scan(&activeSchema); err != nil || activeSchema != schemaName {
		adminPool.Close()
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
		t.Fatalf("current_schema() = %q (err=%v), want %q", activeSchema, err, schemaName)
	}

	t.Cleanup(func() {
		adminPool.Close()
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_, _ = rootPool.Exec(cleanupCtx, "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
	})

	return isolatedEnv{
		scopedURL: scopedURL,
		adminPool: adminPool,
	}
}

func insertPendingSubmission(t *testing.T, ctx context.Context, pool *pgxpool.Pool, problemID int64) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	err := pool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, user_id, language, source_code, session_token_hash, status, total_count)
		VALUES ($1, '00000000-0000-0000-0000-000000000001', 'cpp20', 'int main(){return 0;}', 'session-hash-test', 'PENDING', 6)
		RETURNING id
	`, problemID).Scan(&id)
	if err != nil {
		t.Fatalf("insert pending submission: %v", err)
	}
	return id
}

func TestConcurrentWorkersClaimWithoutDuplicates(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	const totalSubmissions = 12
	const workerCount = 10

	expectedIDs := make(map[uuid.UUID]struct{}, totalSubmissions)
	for i := 0; i < totalSubmissions; i++ {
		id := insertPendingSubmission(t, ctx, env.adminPool, 1)
		expectedIDs[id] = struct{}{}
	}

	workers := make([]*store.Store, 0, workerCount)
	for i := 0; i < workerCount; i++ {
		w, err := store.New(ctx, env.scopedURL)
		if err != nil {
			t.Fatalf("create worker store %d: %v", i, err)
		}
		defer w.Close()
		workers = append(workers, w)
	}

	var (
		mu      sync.Mutex
		claimed = make(map[uuid.UUID]store.ClaimedSubmission, totalSubmissions)
		tokens  = make(map[[16]byte]struct{}, totalSubmissions)
		errs    []error
		start   = make(chan struct{})
		wg      sync.WaitGroup
	)

	for _, workerStore := range workers {
		wg.Add(1)
		go func(ws *store.Store) {
			defer wg.Done()
			<-start
			for {
				got, err := ws.Claim(ctx, 60, 3)
				if err != nil {
					mu.Lock()
					errs = append(errs, err)
					mu.Unlock()
					return
				}
				if got == nil {
					return
				}
				mu.Lock()
				if _, dup := claimed[got.ID]; dup {
					errs = append(errs, fmt.Errorf("submission %s claimed by multiple workers", got.ID))
				}
				if !got.ClaimToken.Valid {
					errs = append(errs, fmt.Errorf("submission %s missing claim_token", got.ID))
				}
				if _, dupToken := tokens[got.ClaimToken.Bytes]; dupToken {
					errs = append(errs, fmt.Errorf("duplicate claim_token generated for %s", got.ID))
				}
				claimed[got.ID] = *got
				tokens[got.ClaimToken.Bytes] = struct{}{}
				mu.Unlock()
			}
		}(workerStore)
	}

	close(start)
	wg.Wait()

	if len(errs) > 0 {
		t.Fatalf("concurrent claim errors: %v", errs)
	}
	if len(claimed) != totalSubmissions {
		t.Fatalf("claimed %d submissions, want %d", len(claimed), totalSubmissions)
	}
	for id := range expectedIDs {
		item, ok := claimed[id]
		if !ok {
			t.Errorf("submission %s was never claimed", id)
			continue
		}
		if item.AttemptCount != 1 {
			t.Errorf("submission %s attempt_count = %d, want 1", id, item.AttemptCount)
		}
	}
}

func TestExpiredLeaseReclaimAndStaleWorkerRejection(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	submissionID := insertPendingSubmission(t, ctx, env.adminPool, 1)

	workerA, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatalf("create worker A: %v", err)
	}
	defer workerA.Close()

	workerB, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatalf("create worker B: %v", err)
	}
	defer workerB.Close()

	claimA, err := workerA.Claim(ctx, 60, 3)
	if err != nil || claimA == nil {
		t.Fatalf("worker A claim = (%v, %v), want claimed submission", claimA, err)
	}
	if claimA.ID != submissionID || claimA.AttemptCount != 1 {
		t.Fatalf("claimA = %+v", claimA)
	}

	// Simulate Worker A freezing past its lease window.
	if _, err := env.adminPool.Exec(
		ctx,
		`UPDATE submissions SET lease_until = now() - interval '5 seconds' WHERE id = $1`,
		submissionID,
	); err != nil {
		t.Fatalf("expire lease: %v", err)
	}

	claimB, err := workerB.Claim(ctx, 60, 3)
	if err != nil || claimB == nil {
		t.Fatalf("worker B reclaim = (%v, %v), want reclaimed submission", claimB, err)
	}
	if claimB.ID != submissionID || claimB.AttemptCount != 2 {
		t.Fatalf("claimB = %+v, want attempt 2", claimB)
	}
	if claimB.ClaimToken == claimA.ClaimToken {
		t.Fatal("reclaim must rotate claim_token")
	}

	// Stale Worker A wakes up: both lease extension and verdict writeback must fail.
	extendedByStale, err := workerA.ExtendLease(ctx, submissionID, claimA.ClaimToken, 60)
	if err != nil {
		t.Fatalf("stale ExtendLease error: %v", err)
	}
	if extendedByStale {
		t.Fatal("stale worker must not extend lease after reclaim")
	}

	finishedByStale, err := workerA.Finish(ctx, store.FinishParams{
		ID:          submissionID,
		ClaimToken:  claimA.ClaimToken,
		Verdict:     "WA",
		PassedCount: int32ptr(0),
		TotalCount:  6,
	})
	if err != nil {
		t.Fatalf("stale Finish error: %v", err)
	}
	if finishedByStale {
		t.Fatal("stale worker must not overwrite superseded submission")
	}

	// Active Worker B extends lease and writes the authoritative AC verdict.
	extendedByActive, err := workerB.ExtendLease(ctx, submissionID, claimB.ClaimToken, 60)
	if err != nil || !extendedByActive {
		t.Fatalf("active ExtendLease = (%v, %v), want (true, nil)", extendedByActive, err)
	}

	timeMs := int32(7)
	memoryKb := int32(1024)
	envVersion := "go-judge-v1.14.1/cpp20"
	finishedByActive, err := workerB.Finish(ctx, store.FinishParams{
		ID:              submissionID,
		ClaimToken:      claimB.ClaimToken,
		Verdict:         "AC",
		PassedCount:     int32ptr(6),
		TotalCount:      6,
		TimeMs:          &timeMs,
		MemoryKb:        &memoryKb,
		JudgeEnvVersion: &envVersion,
		TestResults: []store.TestResult{
			{Ordinal: 1, IsSample: true, Verdict: "AC", TimeMs: 4, MemoryKb: 1024},
			{Ordinal: 2, IsSample: false, Verdict: "AC", TimeMs: 7, MemoryKb: 1024},
		},
	})
	if err != nil || !finishedByActive {
		t.Fatalf("active Finish = (%v, %v), want (true, nil)", finishedByActive, err)
	}

	var storedResultCount int
	if err := env.adminPool.QueryRow(
		ctx,
		`SELECT count(*) FROM submission_test_results WHERE submission_id = $1`,
		submissionID,
	).Scan(&storedResultCount); err != nil {
		t.Fatalf("count stored test results: %v", err)
	}
	if storedResultCount != 2 {
		t.Fatalf("stored test results = %d, want 2", storedResultCount)
	}

	// Duplicate Finish call with the same token must also be rejected once FINISHED.
	duplicateFinish, err := workerB.Finish(ctx, store.FinishParams{
		ID:          submissionID,
		ClaimToken:  claimB.ClaimToken,
		Verdict:     "WA",
		PassedCount: int32ptr(0),
		TotalCount:  6,
	})
	if err != nil || duplicateFinish {
		t.Fatalf("duplicate Finish = (%v, %v), want (false, nil)", duplicateFinish, err)
	}

	var (
		status      string
		verdict     string
		passedCount int32
		leaseNull   bool
		finishedSet bool
	)
	if err := env.adminPool.QueryRow(ctx, `
		SELECT status, verdict, passed_count, lease_until IS NULL, finished_at IS NOT NULL
		FROM submissions
		WHERE id = $1
	`, submissionID).Scan(&status, &verdict, &passedCount, &leaseNull, &finishedSet); err != nil {
		t.Fatalf("query final row: %v", err)
	}
	if status != "FINISHED" || verdict != "AC" || passedCount != 6 || !leaseNull || !finishedSet {
		t.Fatalf(
			"final row = (status=%q verdict=%q passed=%d leaseNull=%v finishedSet=%v)",
			status, verdict, passedCount, leaseNull, finishedSet,
		)
	}
}

func TestExhaustedExpiredSubmissionMarkedSystemError(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	submissionID := insertPendingSubmission(t, ctx, env.adminPool, 1)

	worker, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatalf("create worker: %v", err)
	}
	defer worker.Close()

	const maxAttempts = 3
	for attempt := int32(1); attempt <= maxAttempts; attempt++ {
		claimed, err := worker.Claim(ctx, 60, maxAttempts)
		if err != nil || claimed == nil {
			t.Fatalf("attempt %d claim = (%v, %v)", attempt, claimed, err)
		}
		if claimed.AttemptCount != attempt {
			t.Fatalf("attempt_count = %d, want %d", claimed.AttemptCount, attempt)
		}
		if _, err := env.adminPool.Exec(
			ctx,
			`UPDATE submissions SET lease_until = now() - interval '5 seconds' WHERE id = $1`,
			submissionID,
		); err != nil {
			t.Fatalf("expire lease at attempt %d: %v", attempt, err)
		}
	}

	// Next Claim must mark the exhausted submission as FINISHED + SE and return no task.
	next, err := worker.Claim(ctx, 60, maxAttempts)
	if err != nil {
		t.Fatalf("post-exhaustion Claim error: %v", err)
	}
	if next != nil {
		t.Fatalf("exhausted submission must not be claimed again; got %+v", next)
	}

	var (
		status       string
		verdict      string
		attemptCount int32
		leaseNull    bool
		finishedSet  bool
	)
	if err := env.adminPool.QueryRow(ctx, `
		SELECT status, verdict, attempt_count, lease_until IS NULL, finished_at IS NOT NULL
		FROM submissions
		WHERE id = $1
	`, submissionID).Scan(&status, &verdict, &attemptCount, &leaseNull, &finishedSet); err != nil {
		t.Fatalf("query exhausted submission: %v", err)
	}
	if status != "FINISHED" || verdict != "SE" || attemptCount != maxAttempts || !leaseNull || !finishedSet {
		t.Fatalf(
			"exhausted submission = (status=%q verdict=%q attempts=%d leaseNull=%v finishedSet=%v)",
			status, verdict, attemptCount, leaseNull, finishedSet,
		)
	}
}

func TestClaimReturnsBoundTestSetAndManifest(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx := context.Background()
	submissionID := insertPendingSubmission(t, ctx, env.adminPool, 1)
	worker, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer worker.Close()

	claimed, err := worker.Claim(ctx, 60, 3)
	if err != nil {
		t.Fatal(err)
	}
	if claimed.ID != submissionID || claimed.TestSetID == uuid.Nil || claimed.TestSetStorageKey == "" ||
		claimed.TestSetSHA256 != "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" {
		t.Fatalf("claim test-set binding = %+v", claimed)
	}
	manifests, err := worker.TestSetManifests(ctx, claimed.TestSetID)
	if err != nil {
		t.Fatal(err)
	}
	if len(manifests) != 6 {
		t.Fatalf("manifest count = %d, want 6", len(manifests))
	}
	hasSample := false
	for _, item := range manifests {
		hasSample = hasSample || item.IsSample
	}
	if !hasSample {
		t.Fatal("manifest must preserve public sample markers")
	}
	active, err := worker.ActiveTestSet(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if active.ID != claimed.TestSetID || active.StorageKey != claimed.TestSetStorageKey {
		t.Fatalf("active test set = %+v", active)
	}
}

func TestClaimAndFinishSolutionVerification(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx := context.Background()

	var testSetID uuid.UUID
	if err := env.adminPool.QueryRow(ctx, `SELECT active_testset_id FROM problems WHERE id = 1`).Scan(&testSetID); err != nil {
		t.Fatal(err)
	}
	var verID uuid.UUID
	if err := env.adminPool.QueryRow(ctx, `
		INSERT INTO solution_verifications (problem_id, testset_id, requested_by, language, source_code, time_limit_ms, memory_limit_mb, total_count)
		VALUES (1, $1, '00000000-0000-0000-0000-000000000001', 'cpp20', 'int main(){return 0;}', 1000, 256, 6)
		RETURNING id
	`, testSetID).Scan(&verID); err != nil {
		t.Fatal(err)
	}

	worker, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer worker.Close()

	claimed, err := worker.ClaimSolutionVerification(ctx, 60)
	if err != nil || claimed == nil {
		t.Fatalf("ClaimSolutionVerification = (%v, %v)", claimed, err)
	}
	if claimed.ID != verID || claimed.TestSetID != testSetID {
		t.Fatalf("claimed = %+v", claimed)
	}

	maxTime := int32(9)
	maxMem := int32(1024)
	envVer := "go-judge-v1.14.1/cpp20"
	ok, err := worker.FinishSolutionVerification(ctx, store.FinishSolutionVerificationParams{
		ID:              claimed.ID,
		ClaimToken:      claimed.ClaimToken,
		Verdict:         "AC",
		PassedCount:     6,
		TotalCount:      6,
		MaxTimeMs:       &maxTime,
		MaxMemoryKb:     &maxMem,
		JudgeEnvVersion: &envVer,
		Cases:           []map[string]any{{"ordinal": 1, "isSample": true, "verdict": "AC", "timeMs": 9, "memoryKb": 1024}},
	})
	if err != nil || !ok {
		t.Fatalf("FinishSolutionVerification = (%v, %v)", ok, err)
	}
}

func TestClaimPriorityAndJudgeAttemptsInWorkerStore(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx := context.Background()

	var testSetID uuid.UUID
	if err := env.adminPool.QueryRow(ctx, `SELECT active_testset_id FROM problems WHERE id = 1`).Scan(&testSetID); err != nil {
		t.Fatal(err)
	}

	var subRejudge, subRealtime, subContest uuid.UUID
	if err := env.adminPool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, user_id, session_token_hash, testset_id, language, source_code, status, queue_priority, total_count)
		VALUES (1, '00000000-0000-0000-0000-000000000001', '', $1, 'cpp20', 'int main(){}', 'PENDING', 'rejudge', 6)
		RETURNING id
	`, testSetID).Scan(&subRejudge); err != nil {
		t.Fatal(err)
	}
	if err := env.adminPool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, user_id, session_token_hash, testset_id, language, source_code, status, queue_priority, total_count)
		VALUES (1, '00000000-0000-0000-0000-000000000001', '', $1, 'cpp20', 'int main(){}', 'PENDING', 'realtime', 6)
		RETURNING id
	`, testSetID).Scan(&subRealtime); err != nil {
		t.Fatal(err)
	}
	if err := env.adminPool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, user_id, session_token_hash, testset_id, language, source_code, status, queue_priority, total_count)
		VALUES (1, '00000000-0000-0000-0000-000000000001', '', $1, 'cpp20', 'int main(){}', 'PENDING', 'contest', 6)
		RETURNING id
	`, testSetID).Scan(&subContest); err != nil {
		t.Fatal(err)
	}

	worker, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer worker.Close()
	worker.SetWorkerID("worker-priority-1")

	c1, err := worker.Claim(ctx, 60, 3)
	if err != nil || c1 == nil || c1.ID != subContest {
		t.Fatalf("1st claim = (%+v, %v), want contest %s", c1, err, subContest)
	}
	c2, err := worker.Claim(ctx, 60, 3)
	if err != nil || c2 == nil || c2.ID != subRealtime {
		t.Fatalf("2nd claim = (%+v, %v), want realtime %s", c2, err, subRealtime)
	}
	c3, err := worker.ClaimByID(ctx, subRejudge, 60, 3)
	if err != nil || c3 == nil || c3.ID != subRejudge {
		t.Fatalf("3rd ClaimByID = (%+v, %v), want rejudge %s", c3, err, subRejudge)
	}

	ok, err := worker.Finish(ctx, store.FinishParams{
		ID: c1.ID, ClaimToken: c1.ClaimToken, Verdict: "AC", PassedCount: int32ptr(6), TotalCount: 6,
		TestResults: []store.TestResult{{Ordinal: 1, IsSample: true, Verdict: "AC", TimeMs: 3, MemoryKb: 256}},
	})
	if err != nil || !ok {
		t.Fatalf("Finish contest = (%v, %v)", ok, err)
	}

	var attemptVerdict string
	var attemptWorker string
	if err := env.adminPool.QueryRow(ctx, `
		SELECT verdict, worker_id FROM judge_attempts WHERE submission_id = $1 AND attempt_no = 1
	`, c1.ID).Scan(&attemptVerdict, &attemptWorker); err != nil {
		t.Fatal(err)
	}
	if attemptVerdict != "AC" || attemptWorker != "worker-priority-1" {
		t.Fatalf("attempt = (%q, %q), want (AC, worker-priority-1)", attemptVerdict, attemptWorker)
	}
}

func int32ptr(v int32) *int32 { return &v }
