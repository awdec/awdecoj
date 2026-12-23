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

func TestPostgresOutboxRejudgeAttemptsBatchesAndCancel(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL rejudge tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	schema := "rejudge_it_" + hex.EncodeToString(suffix[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		rootPool.Close()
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
	// Verify migration 00009 rolls back cleanly to 8 and reapplies.
	if err := migrations.DownTo(sqlDB, 8); err != nil {
		t.Fatalf("migrations.DownTo(8): %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("migrations.Up after rollback: %v", err)
	}

	apiStore, err := store.NewPostgres(ctx, scopedURL)
	if err != nil {
		t.Fatalf("NewPostgres: %v", err)
	}
	defer apiStore.Close()

	workerPool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		t.Fatalf("workerPool: %v", err)
	}
	defer workerPool.Close()
	wq := sqldb.New(workerPool)

	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: t.TempDir()})
	if err != nil {
		t.Fatalf("objstore.New: %v", err)
	}
	apiStore.SetObjectStore(objects)

	miniRedis, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("StartMiniServer: %v", err)
	}
	defer miniRedis.Close()

	redisClient, err := redisclient.New(miniRedis.URL())
	if err != nil {
		t.Fatalf("redisclient.New: %v", err)
	}
	relay := store.NewOutboxRelay(apiStore, redisClient, nil)
	apiStore.SetOutboxRelay(relay)

	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	prob, err := apiStore.CreateAdminProblem(ctx, store.CreateAdminProblemParams{
		Code: "P5001", Slug: "rejudge-float-it", Title: "重判测试题",
		Difficulty: "easy", Tags: []string{"浮点"}, StatementMD: "## 题目",
		TimeLimitMs: 1000, MemoryLimitMb: 256, CreatedBy: adminID,
	})
	if err != nil {
		t.Fatalf("CreateAdminProblem: %v", err)
	}

	ts, err := apiStore.UploadAdminProblemTestSetCases(ctx, prob.ID, adminID, []testset.Case{
		{Ordinal: 1, IsSample: true, Input: "1\n", Output: "1.0\n"},
	}, &store.TestSetCheckerOptions{
		CheckerType:   store.CheckerTypeFloatEps,
		CheckerConfig: &store.CheckerConfig{AbsEps: 1e-4, RelEps: 1e-4},
	})
	if err != nil {
		t.Fatalf("UploadAdminProblemTestSetCases: %v", err)
	}
	if _, err := apiStore.ActivateAdminProblemTestSet(ctx, prob.ID, ts.ID, nil, nil); err != nil {
		t.Fatalf("ActivateAdminProblemTestSet: %v", err)
	}
	if _, err := apiStore.PublishAdminProblem(ctx, prob.ID, "PUBLIC"); err != nil {
		t.Fatalf("PublishAdminProblem: %v", err)
	}

	sub, err := apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID: prob.ID, Language: "cpp20", SourceCode: "int main(){return 0;}", UserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateSubmissionForUser: %v", err)
	}

	// Drain transactional outbox -> Redis Streams.
	flushed, err := relay.FlushOnce(ctx)
	if err != nil || flushed != 1 {
		t.Fatalf("FlushOnce = (%d, %v), want (1, nil)", flushed, err)
	}

	claimed, err := wq.ClaimSubmissionByID(ctx, sqldb.ClaimSubmissionByIDParams{
		ID: sub.ID, LeaseSeconds: 60, MaxAttempts: 3,
	})
	if err != nil {
		t.Fatalf("ClaimSubmissionByID: %v", err)
	}
	if claimed.CheckerType != "float_eps" {
		t.Fatalf("checkerType = %q, want float_eps", claimed.CheckerType)
	}
	if err := wq.InsertJudgeAttempt(ctx, sqldb.InsertJudgeAttemptParams{
		SubmissionID: claimed.ID, AttemptNo: claimed.JudgeAttemptSeq,
		TriggerReason: "INITIAL", RejudgeBatchID: claimed.RejudgeBatchID,
		CheckerType: claimed.CheckerType, CheckerConfig: claimed.CheckerConfig,
		TestsetID: pgtype.UUID{Bytes: claimed.TestsetID, Valid: true}, WorkerID: "worker-it-1",
	}); err != nil {
		t.Fatalf("InsertJudgeAttempt 1: %v", err)
	}

	waVerdict := "WA"
	if affected, err := wq.FinishSubmission(ctx, sqldb.FinishSubmissionParams{
		ID: claimed.ID, ClaimToken: claimed.ClaimToken, Verdict: &waVerdict,
		PassedCount: int32PtrTest(0), TotalCount: 1,
	}); err != nil || affected != 1 {
		t.Fatalf("Finish initial = (%d, %v)", affected, err)
	}
	if err := wq.FinishJudgeAttempt(ctx, sqldb.FinishJudgeAttemptParams{
		SubmissionID: claimed.ID, Verdict: &waVerdict, PassedCount: int32PtrTest(0), TotalCount: 1, ResultsJson: []byte(`[]`),
	}); err != nil {
		t.Fatalf("FinishJudgeAttempt 1: %v", err)
	}

	// Problem-wide rejudge creates batch, archives attempt #1, and queues attempt #2 with rejudge priority.
	batch, err := apiStore.RejudgeProblem(ctx, prob.ID, adminID)
	if err != nil || batch.TotalCount != 1 {
		t.Fatalf("RejudgeProblem = (%+v, %v)", batch, err)
	}
	flushed2, err := relay.FlushOnce(ctx)
	if err != nil || flushed2 != 1 {
		t.Fatalf("FlushOnce rejudge = (%d, %v), want (1, nil)", flushed2, err)
	}

	claimed2, err := wq.ClaimSubmissionByID(ctx, sqldb.ClaimSubmissionByIDParams{
		ID: sub.ID, LeaseSeconds: 60, MaxAttempts: 3,
	})
	if err != nil || claimed2.JudgeAttemptSeq != 2 {
		t.Fatalf("ClaimSubmissionByID rejudge = (%+v, %v)", claimed2, err)
	}
	if err := wq.InsertJudgeAttempt(ctx, sqldb.InsertJudgeAttemptParams{
		SubmissionID: claimed2.ID, AttemptNo: claimed2.JudgeAttemptSeq,
		TriggerReason: "ADMIN_REJUDGE", RejudgeBatchID: claimed2.RejudgeBatchID,
		CheckerType: claimed2.CheckerType, CheckerConfig: claimed2.CheckerConfig,
		TestsetID: pgtype.UUID{Bytes: claimed2.TestsetID, Valid: true}, WorkerID: "worker-it-1",
	}); err != nil {
		t.Fatalf("InsertJudgeAttempt 2: %v", err)
	}
	acVerdict := "AC"
	if affected, err := wq.FinishSubmission(ctx, sqldb.FinishSubmissionParams{
		ID: claimed2.ID, ClaimToken: claimed2.ClaimToken, Verdict: &acVerdict,
		PassedCount: int32PtrTest(1), TotalCount: 1,
	}); err != nil || affected != 1 {
		t.Fatalf("Finish rejudge = (%d, %v)", affected, err)
	}
	if err := wq.FinishJudgeAttempt(ctx, sqldb.FinishJudgeAttemptParams{
		SubmissionID: claimed2.ID, Verdict: &acVerdict, PassedCount: int32PtrTest(1), TotalCount: 1, ResultsJson: []byte(`[]`),
	}); err != nil {
		t.Fatalf("FinishJudgeAttempt 2: %v", err)
	}
	if err := wq.RefreshRejudgeBatchProgress(ctx, batch.ID); err != nil {
		t.Fatalf("RefreshRejudgeBatchProgress: %v", err)
	}

	batchAfter, err := apiStore.GetRejudgeBatch(ctx, batch.ID)
	if err != nil || batchAfter.Status != "FINISHED" || batchAfter.CompletedCount != 1 {
		t.Fatalf("GetRejudgeBatch = (%+v, %v), want FINISHED 1/1", batchAfter, err)
	}

	attempts, err := apiStore.ListSubmissionAttempts(ctx, sub.ID)
	if err != nil || len(attempts) != 2 {
		t.Fatalf("ListSubmissionAttempts len=%d err=%v, want 2", len(attempts), err)
	}
	if attempts[0].TriggerReason != "ADMIN_REJUDGE" || *attempts[0].Verdict != "AC" ||
		attempts[1].TriggerReason != "INITIAL" || *attempts[1].Verdict != "WA" {
		t.Fatalf("unexpected attempts order/history: %+v", attempts)
	}

	// Cancel a pending submission cleanly.
	subPending, err := apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID: prob.ID, Language: "python3", SourceCode: "print(1)", UserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateSubmissionForUser pending: %v", err)
	}
	cancelled, err := apiStore.CancelSubmission(ctx, subPending.ID)
	if err != nil || cancelled.Status != "CANCELLED" {
		t.Fatalf("CancelSubmission = (%+v, %v)", cancelled, err)
	}
	if _, err := apiStore.CancelSubmission(ctx, subPending.ID); !errors.Is(err, store.ErrConflict) {
		t.Fatalf("duplicate CancelSubmission err = %v, want ErrConflict", err)
	}

	overview, err := apiStore.GetQueueOverviewDB(ctx)
	if err != nil || overview.StatusCounts.Cancelled < 1 || overview.StatusCounts.Finished < 1 {
		t.Fatalf("GetQueueOverviewDB = (%+v, %v)", overview, err)
	}
}

func int32PtrTest(v int32) *int32 { return &v }
