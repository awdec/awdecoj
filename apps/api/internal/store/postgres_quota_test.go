package store_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func TestPostgresSubmissionInFlightAndDailyQuotas(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)

	// Create 3 in-flight submissions; the 4th must be rejected by MaxInFlight=3.
	var firstIDs []store.Submission
	for i := range 3 {
		sub, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
			ProblemID:   env.problemID,
			Language:    "cpp20",
			SourceCode:  "int main(){return 0;}",
			UserID:      env.adminID,
			MaxInFlight: 3,
			DailyQuota:  200,
		})
		if err != nil {
			t.Fatalf("submission %d failed: %v", i+1, err)
		}
		firstIDs = append(firstIDs, sub)
	}

	if _, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID:   env.problemID,
		Language:    "cpp20",
		SourceCode:  "int main(){return 0;}",
		UserID:      env.adminID,
		MaxInFlight: 3,
		DailyQuota:  200,
	}); !errors.Is(err, store.ErrInFlightLimitExceeded) {
		t.Fatalf("4th in-flight err = %v, want ErrInFlightLimitExceeded", err)
	}

	// Finish one submission and rejudge it: admin rejudge runs with queue_priority='rejudge'
	// and must not count against the user's in-flight submission limit.
	env.judge(ctx, t, firstIDs[0].ID, "AC")
	if _, err := env.apiStore.RejudgeSubmission(ctx, firstIDs[0].ID); err != nil {
		t.Fatalf("RejudgeSubmission: %v", err)
	}

	// Now 2 realtime + 1 rejudge are PENDING; a 3rd realtime submission must succeed.
	thirdRealtime, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID:   env.problemID,
		Language:    "cpp20",
		SourceCode:  "int main(){return 0;}",
		UserID:      env.adminID,
		MaxInFlight: 3,
		DailyQuota:  200,
	})
	if err != nil {
		t.Fatalf("submission during active rejudge failed: %v", err)
	}

	// Cancelling one frees an in-flight slot, and DailyQuota=4 blocks the 5th submission today.
	if _, err := env.apiStore.CancelSubmission(ctx, thirdRealtime.ID); err != nil {
		t.Fatalf("CancelSubmission: %v", err)
	}
	if _, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID:   env.problemID,
		Language:    "cpp20",
		SourceCode:  "int main(){return 0;}",
		UserID:      env.adminID,
		MaxInFlight: 3,
		DailyQuota:  4,
	}); !errors.Is(err, store.ErrDailyQuotaExceeded) {
		t.Fatalf("5th daily submission err = %v, want ErrDailyQuotaExceeded", err)
	}

	// Backdate one submission before UTC midnight: daily count drops from 4 to 3, so a new
	// submission succeeds even after rejudging yesterday's submission today.
	yesterdayUTC := time.Now().UTC().Truncate(24 * time.Hour).Add(-time.Minute)
	if _, err := env.pool.Exec(ctx, "UPDATE submissions SET created_at = $1 WHERE id = $2", yesterdayUTC, thirdRealtime.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := env.apiStore.RejudgeSubmission(ctx, thirdRealtime.ID); err != nil {
		t.Fatalf("RejudgeSubmission on yesterday row: %v", err)
	}
	if _, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
		ProblemID:   env.problemID,
		Language:    "cpp20",
		SourceCode:  "int main(){return 0;}",
		UserID:      env.adminID,
		MaxInFlight: 10,
		DailyQuota:  4,
	}); err != nil {
		t.Fatalf("submission after UTC midnight rollover failed: %v", err)
	}
}

func TestPostgresSubmissionQuotaConcurrentLock(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)

	const workers = 8
	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		accepted int
		rejected int
	)
	wg.Add(workers)
	for range workers {
		go func() {
			defer wg.Done()
			_, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
				ProblemID:   env.problemID,
				Language:    "cpp20",
				SourceCode:  "int main(){return 0;}",
				UserID:      env.adminID,
				MaxInFlight: 3,
				DailyQuota:  200,
			})
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				accepted++
			case errors.Is(err, store.ErrInFlightLimitExceeded):
				rejected++
			default:
				t.Errorf("unexpected concurrent error: %v", err)
			}
		}()
	}
	wg.Wait()

	if accepted != 3 || rejected != workers-3 {
		t.Fatalf("concurrent burst accepted=%d rejected=%d, want 3 accepted / %d rejected", accepted, rejected, workers-3)
	}
}
