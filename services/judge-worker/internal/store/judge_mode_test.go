package store_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	sqldb "github.com/awdec/modern-oj/internal/store/db"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
)

func insertModeSubmission(t *testing.T, ctx context.Context, pool *pgxpool.Pool, mode string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	err := pool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, user_id, language, judge_mode, source_code, session_token_hash, status, total_count)
		VALUES (1, '00000000-0000-0000-0000-000000000001', 'cpp20', $1, 'int main(){return 0;}', 'session-mode-hash', 'PENDING', 6)
		RETURNING id
	`, mode).Scan(&id)
	if err != nil {
		t.Fatalf("insert mode submission: %v", err)
	}
	return id
}

func TestWorkerModeFinishAndRejudgeReset(t *testing.T) {
	env := setupIsolatedPostgres(t)
	ctx := context.Background()

	w, err := store.New(ctx, env.scopedURL)
	if err != nil {
		t.Fatalf("store.New: %v", err)
	}
	defer w.Close()

	// IOI：记录均分分数、通过点数和逐点结果。
	ioiID := insertModeSubmission(t, ctx, env.adminPool, "ioi")
	ioiClaim, err := w.ClaimByID(ctx, ioiID, 60, 3)
	if err != nil || ioiClaim == nil {
		t.Fatalf("claim ioi: %v", err)
	}
	if ioiClaim.JudgeMode != "ioi" {
		t.Fatalf("claimed IOI JudgeMode = %q", ioiClaim.JudgeMode)
	}
	score := 66.67
	if ok, err := w.Finish(ctx, store.FinishParams{
		ID:          ioiID,
		ClaimToken:  ioiClaim.ClaimToken,
		Verdict:     "WA",
		PassedCount: int32ptr(4),
		Score:       &score,
		TotalCount:  6,
		CurrentCase: 6,
		TestResults: []store.TestResult{
			{Ordinal: 1, Verdict: "AC", TimeMs: 3, MemoryKb: 1024},
			{Ordinal: 2, Verdict: "WA", TimeMs: 3, MemoryKb: 1024},
		},
	}); err != nil || !ok {
		t.Fatalf("finish ioi = (%v, %v)", ok, err)
	}
	var gotScore *float64
	var gotPassed *int32
	if err := env.adminPool.QueryRow(ctx, "SELECT passed_count, score FROM submissions WHERE id = $1", ioiID).Scan(&gotPassed, &gotScore); err != nil {
		t.Fatalf("read ioi row: %v", err)
	}
	if gotScore == nil || *gotScore != 66.67 || gotPassed == nil || *gotPassed != 4 {
		t.Fatalf("ioi stored passed=%v score=%v", gotPassed, gotScore)
	}

	// ICPC：不记录通过点数与分数，无逐点结果行，attempt 审计保持数值兼容。
	icpcID := insertModeSubmission(t, ctx, env.adminPool, "icpc")
	icpcClaim, err := w.ClaimByID(ctx, icpcID, 60, 3)
	if err != nil || icpcClaim == nil {
		t.Fatalf("claim icpc: %v", err)
	}
	if icpcClaim.JudgeMode != "icpc" {
		t.Fatalf("claimed ICPC JudgeMode = %q", icpcClaim.JudgeMode)
	}
	if ok, err := w.Finish(ctx, store.FinishParams{
		ID:          icpcID,
		ClaimToken:  icpcClaim.ClaimToken,
		Verdict:     "WA",
		PassedCount: nil,
		Score:       nil,
		TotalCount:  6,
		CurrentCase: 2,
	}); err != nil || !ok {
		t.Fatalf("finish icpc = (%v, %v)", ok, err)
	}
	if err := env.adminPool.QueryRow(ctx, "SELECT passed_count, score, current_case FROM submissions WHERE id = $1", icpcID).Scan(&gotPassed, &gotScore, new(int32)); err != nil {
		t.Fatalf("read icpc row: %v", err)
	}
	if gotPassed != nil || gotScore != nil {
		t.Fatalf("ICPC recorded pass/score unexpectedly: passed=%v score=%v", gotPassed, gotScore)
	}
	var caseRows int
	if err := env.adminPool.QueryRow(ctx, "SELECT count(*) FROM submission_test_results WHERE submission_id = $1", icpcID).Scan(&caseRows); err != nil || caseRows != 0 {
		t.Fatalf("ICPC test result rows = %d (err=%v), want 0", caseRows, err)
	}
	var currentCase int
	_ = env.adminPool.QueryRow(ctx, "SELECT current_case FROM submissions WHERE id = $1", icpcID).Scan(&currentCase)
	if currentCase != 2 {
		t.Fatalf("ICPC current_case = %d, want 2 executed cases", currentCase)
	}

	// 重判重置：清空 score / passed_count，但保持提交时绑定的 judge_mode 不变。
	q := sqldb.New(env.adminPool)
	if _, err := q.ResetSubmissionForRejudge(ctx, sqldb.ResetSubmissionForRejudgeParams{
		ID:               icpcID,
		TotalCount:       6,
		JudgeAttemptSeq:  2,
		ProblemVersionID: pgtype.UUID{},
		TestsetID:        pgtype.UUID{},
		RejudgeBatchID:   pgtype.UUID{},
	}); err != nil {
		t.Fatalf("ResetSubmissionForRejudge: %v", err)
	}
	_ = env.adminPool.QueryRow(ctx, "SELECT passed_count, score, current_case FROM submissions WHERE id = $1", icpcID).Scan(&gotPassed, &gotScore, &currentCase)
	if gotPassed != nil || gotScore != nil {
		t.Fatalf("after reset ICPC row still has values: %v %v", gotPassed, gotScore)
	}
	reclaim, err := w.ClaimByID(ctx, icpcID, 60, 5)
	if err != nil || reclaim == nil || reclaim.JudgeMode != "icpc" {
		t.Fatalf("reclaim after rejudge = (%+v, %v), want bound icpc mode", reclaim, err)
	}
}
