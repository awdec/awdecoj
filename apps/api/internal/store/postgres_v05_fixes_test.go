package store_test

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/url"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/redisclient"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
	"github.com/awdec/modern-oj/internal/testset"
)

type v05Env struct {
	apiStore  *store.Postgres
	wq        *sqldb.Queries
	pool      *pgxpool.Pool
	adminID   uuid.UUID
	problemID int64
}

// newV05Env builds an isolated schema with a published one-case problem and no outbox relay attached.
func newV05Env(t *testing.T, checker *store.TestSetCheckerOptions) *v05Env {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	t.Cleanup(cancel)

	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL tests")
	}

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	schema := "v05_fix_" + hex.EncodeToString(suffix[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schema+" CASCADE")
		rootPool.Close()
	})

	parsed, err := url.Parse(baseURL)
	if err != nil {
		t.Fatal(err)
	}
	q := parsed.Query()
	q.Set("search_path", schema)
	parsed.RawQuery = q.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("migrations.Up: %v", err)
	}

	apiStore, err := store.NewPostgres(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(apiStore.Close)
	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	apiStore.SetObjectStore(objects)

	pool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)

	env := &v05Env{apiStore: apiStore, wq: sqldb.New(pool), pool: pool, adminID: uuid.MustParse("00000000-0000-0000-0000-000000000001")}
	env.problemID = env.createProblem(ctx, t, checker)
	return env
}

func (e *v05Env) createProblem(ctx context.Context, t *testing.T, checker *store.TestSetCheckerOptions) int64 {
	t.Helper()
	prob, err := e.apiStore.CreateAdminProblem(ctx, store.CreateAdminProblemParams{
		Code: "P9001", Slug: "v05-fix-" + uuid.NewString()[:8], Title: "fix", Difficulty: "easy", Tags: []string{},
		StatementMD: "## x", TimeLimitMs: 1000, MemoryLimitMb: 256, CreatedBy: e.adminID,
	})
	if err != nil {
		t.Fatal(err)
	}
	ts, err := e.apiStore.UploadAdminProblemTestSetCases(ctx, prob.ID, e.adminID, []testset.Case{
		{Ordinal: 1, IsSample: true, Input: "1\n", Output: "1\n"},
	}, checker)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.apiStore.ActivateAdminProblemTestSet(ctx, prob.ID, ts.ID, nil, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := e.apiStore.PublishAdminProblem(ctx, prob.ID, "PUBLIC"); err != nil {
		t.Fatal(err)
	}
	return prob.ID
}

func (e *v05Env) submit(ctx context.Context, t *testing.T) store.Submission {
	t.Helper()
	sub, err := e.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID: e.problemID, Language: "cpp20", SourceCode: "int main(){}", UserID: e.adminID,
	})
	if err != nil {
		t.Fatal(err)
	}
	return sub
}

// judge mimics the worker: claim by id, open an attempt row with the checker snapshot, finish, refresh batch.
func (e *v05Env) judge(ctx context.Context, t *testing.T, id uuid.UUID, verdict string) {
	t.Helper()
	claimed, err := e.wq.ClaimSubmissionByID(ctx, sqldb.ClaimSubmissionByIDParams{ID: id, LeaseSeconds: 60, MaxAttempts: 3})
	if err != nil {
		t.Fatal(err)
	}
	if err := e.wq.InsertJudgeAttempt(ctx, sqldb.InsertJudgeAttemptParams{
		SubmissionID: claimed.ID, AttemptNo: claimed.JudgeAttemptSeq, TriggerReason: "INITIAL",
		TestsetID: pgtype.UUID{Bytes: claimed.TestsetID, Valid: true}, WorkerID: "test",
		CheckerType: claimed.CheckerType, CheckerConfig: claimed.CheckerConfig,
	}); err != nil {
		t.Fatal(err)
	}
	v := verdict
	if n, err := e.wq.FinishSubmission(ctx, sqldb.FinishSubmissionParams{
		ID: claimed.ID, ClaimToken: claimed.ClaimToken, Verdict: &v, PassedCount: int32PtrTest(1), TotalCount: 1,
	}); err != nil || n != 1 {
		t.Fatalf("finish %s = (%d, %v)", id, n, err)
	}
	if err := e.wq.FinishJudgeAttempt(ctx, sqldb.FinishJudgeAttemptParams{
		SubmissionID: claimed.ID, Verdict: &v, PassedCount: int32PtrTest(1), TotalCount: 1, ResultsJson: []byte(`[]`),
	}); err != nil {
		t.Fatal(err)
	}
	if claimed.RejudgeBatchID.Valid {
		if err := e.wq.RefreshRejudgeBatchProgress(ctx, uuid.UUID(claimed.RejudgeBatchID.Bytes)); err != nil {
			t.Fatal(err)
		}
	}
}

func (e *v05Env) batchStatus(ctx context.Context, t *testing.T, id uuid.UUID) store.RejudgeBatch {
	t.Helper()
	batch, err := e.apiStore.GetRejudgeBatch(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	return batch
}

// Regression: a FINISHED batch must not fall back to RUNNING after one member is rejudged alone.
func TestPostgresFinishedBatchSurvivesSingleRejudge(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)
	subA, subB := env.submit(ctx, t), env.submit(ctx, t)
	env.judge(ctx, t, subA.ID, "WA")
	env.judge(ctx, t, subB.ID, "WA")

	batch, err := env.apiStore.RejudgeProblem(ctx, env.problemID, env.adminID)
	if err != nil {
		t.Fatal(err)
	}
	env.judge(ctx, t, subA.ID, "AC")
	env.judge(ctx, t, subB.ID, "AC")
	if got := env.batchStatus(ctx, t, batch.ID); got.Status != "FINISHED" || got.CompletedCount != 2 {
		t.Fatalf("precondition: batch = %+v, want FINISHED 2/2", got)
	}

	if _, err := env.apiStore.RejudgeSubmission(ctx, subA.ID); err != nil {
		t.Fatal(err)
	}
	env.judge(ctx, t, subA.ID, "AC")

	got := env.batchStatus(ctx, t, batch.ID)
	if got.Status != "FINISHED" || got.FinishedAt == nil || got.CompletedCount != got.TotalCount {
		t.Fatalf("batch regressed after single rejudge: %+v", got)
	}
}

// A member that leaves a still-running batch through a single rejudge must not keep it from finishing.
func TestPostgresRunningBatchCompletesAfterMemberLeaves(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)
	subA, subB := env.submit(ctx, t), env.submit(ctx, t)
	env.judge(ctx, t, subA.ID, "WA")
	env.judge(ctx, t, subB.ID, "WA")

	batch, err := env.apiStore.RejudgeProblem(ctx, env.problemID, env.adminID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := env.apiStore.RejudgeSubmission(ctx, subA.ID); err != nil {
		t.Fatal(err)
	}
	env.judge(ctx, t, subA.ID, "AC")
	env.judge(ctx, t, subB.ID, "AC")

	got := env.batchStatus(ctx, t, batch.ID)
	if got.Status != "FINISHED" || got.TotalCount != 1 || got.CompletedCount != 1 {
		t.Fatalf("batch with a detached member = %+v, want FINISHED 1/1", got)
	}
}

func TestPostgresOutboxRelayConcurrencyPurgeAndNoRelayMode(t *testing.T) {
	ctx := context.Background()

	// Without a relay (REDIS_URL unset) nothing is written to the outbox: workers poll PostgreSQL.
	bare := newV05Env(t, nil)
	bare.submit(ctx, t)
	if n := bare.count(t, "SELECT count(*) FROM outbox_events"); n != 0 {
		t.Fatalf("outbox rows without relay = %d, want 0", n)
	}

	env := newV05Env(t, nil)
	miniRedis, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatal(err)
	}
	defer miniRedis.Close()
	redisClient, err := redisclient.New(miniRedis.URL())
	if err != nil {
		t.Fatal(err)
	}
	relay := store.NewOutboxRelay(env.apiStore, redisClient, nil)
	env.apiStore.SetOutboxRelay(relay)

	const total = 12
	for range total {
		env.submit(ctx, t)
	}
	if n := env.count(t, "SELECT count(*) FROM outbox_events WHERE published_at IS NULL"); n != total {
		t.Fatalf("unpublished before relay = %d, want %d", n, total)
	}

	// Two relays draining concurrently (as two API instances would) must deliver each event exactly once.
	var published [2]int
	var wg sync.WaitGroup
	for i := range 2 {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			n, err := relay.FlushOnce(ctx)
			if err != nil {
				t.Errorf("relay %d: %v", idx, err)
			}
			published[idx] = n
		}(i)
	}
	wg.Wait()
	if published[0]+published[1] != total {
		t.Fatalf("relays published %d events in total, want %d", published[0]+published[1], total)
	}
	stats, err := redisClient.StreamStats(ctx, redisclient.StreamRealtime, "")
	if err != nil || stats.Length != total {
		t.Fatalf("stream length = (%+v, %v), want %d (no duplicates)", stats, err, total)
	}
	if n := env.count(t, "SELECT count(*) FROM outbox_events WHERE published_at IS NULL"); n != 0 {
		t.Fatalf("unpublished after relay = %d, want 0", n)
	}

	// Published rows past the retention window are pruned; fresh ones are kept.
	if _, err := env.pool.Exec(ctx, "UPDATE outbox_events SET published_at = now() - interval '2 hours' WHERE id % 2 = 0"); err != nil {
		t.Fatal(err)
	}
	deleted, err := env.apiStore.PurgePublishedOutbox(ctx, time.Hour)
	if err != nil || deleted != total/2 {
		t.Fatalf("purge = (%d, %v), want %d deleted", deleted, err, total/2)
	}
	if n := env.count(t, "SELECT count(*) FROM outbox_events"); n != total/2 {
		t.Fatalf("rows after purge = %d, want %d", n, total/2)
	}
}

func TestPostgresCancelClosesAttemptWithoutVerdict(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, &store.TestSetCheckerOptions{
		CheckerType:   store.CheckerTypeFloatEps,
		CheckerConfig: &store.CheckerConfig{AbsEps: 1e-4, RelEps: 1e-4},
	})
	sub := env.submit(ctx, t)
	claimed, err := env.wq.ClaimSubmissionByID(ctx, sqldb.ClaimSubmissionByIDParams{ID: sub.ID, LeaseSeconds: 60, MaxAttempts: 3})
	if err != nil {
		t.Fatal(err)
	}
	if claimed.CheckerType != "float_eps" {
		t.Fatalf("claimed checker = %q, want float_eps", claimed.CheckerType)
	}
	if err := env.wq.InsertJudgeAttempt(ctx, sqldb.InsertJudgeAttemptParams{
		SubmissionID: claimed.ID, AttemptNo: claimed.JudgeAttemptSeq, TriggerReason: "INITIAL",
		TestsetID: pgtype.UUID{Bytes: claimed.TestsetID, Valid: true}, WorkerID: "test",
		CheckerType: claimed.CheckerType, CheckerConfig: claimed.CheckerConfig,
	}); err != nil {
		t.Fatal(err)
	}

	if _, err := env.apiStore.CancelSubmission(ctx, sub.ID); err != nil {
		t.Fatal(err)
	}
	var verdict *string
	var finished bool
	var checkerType string
	if err := env.pool.QueryRow(ctx, "SELECT verdict, finished_at IS NOT NULL, checker_type FROM judge_attempts WHERE submission_id = $1", sub.ID).
		Scan(&verdict, &finished, &checkerType); err != nil {
		t.Fatal(err)
	}
	if verdict != nil || !finished {
		t.Fatalf("cancelled attempt = (verdict=%v, finished=%v), want (nil, true): cancellation is not a system error", verdict, finished)
	}
	if checkerType != "float_eps" {
		t.Fatalf("attempt checker snapshot = %q, want float_eps", checkerType)
	}

	// The attempt history exposes the snapshot so a verdict change can be explained.
	attempts, err := env.apiStore.ListSubmissionAttempts(ctx, sub.ID)
	if err != nil || len(attempts) != 1 || attempts[0].CheckerType != "float_eps" || attempts[0].CheckerConfig.AbsEps != 1e-4 {
		t.Fatalf("attempts = (%+v, %v), want one float_eps snapshot with absEps 1e-4", attempts, err)
	}
}

func (e *v05Env) count(t *testing.T, query string) int {
	t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), query).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}
