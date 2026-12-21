package store_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func TestPostgresProblemHiddenAtWrite(t *testing.T) {
	for _, tc := range []struct {
		name       string
		published  bool
		visibility string
	}{
		{name: "unpublished", published: false, visibility: "PUBLIC"},
		{name: "archived", published: true, visibility: "ARCHIVED"},
		{name: "contest_only", published: true, visibility: "CONTEST_ONLY"},
	} {
		for _, kind := range []string{"submission", "sample"} {
			t.Run(tc.name+"/"+kind, func(t *testing.T) {
				env := newV05Env(t, nil)
				ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
				defer cancel()
				if _, err := env.apiStore.GetProblemByID(ctx, env.problemID); err != nil {
					t.Fatal(err)
				}
				var before int
				if err := env.pool.QueryRow(ctx, "SELECT count(*) FROM outbox_events").Scan(&before); err != nil {
					t.Fatal(err)
				}
				tx, err := env.pool.Begin(ctx)
				if err != nil {
					t.Fatal(err)
				}
				defer func() { _ = tx.Rollback(context.Background()) }()
				if _, err := tx.Exec(ctx, "UPDATE problems SET published=$1, visibility=$2 WHERE id=$3", tc.published, tc.visibility, env.problemID); err != nil {
					t.Fatal(err)
				}

				result := make(chan error, 1)
				go func() {
					if kind == "submission" {
						_, err := env.apiStore.CreateSubmissionForUser(ctx, store.CreateSubmissionForUserParams{
							ProblemID: env.problemID, UserID: env.adminID, Language: "python3", SourceCode: "print(1)", MaxInFlight: 3,
						})
						result <- err
					} else {
						_, err := env.apiStore.CreateSampleRunForUser(ctx, store.CreateSampleRunForUserParams{
							ProblemID: env.problemID, UserID: env.adminID, Language: "python3", SourceCode: "print(1)",
						})
						result <- err
					}
				}()

				// 以 PostgreSQL 的实际锁等待为同步点，保证写请求已看到变更前的快照。
				tick := time.NewTicker(10 * time.Millisecond)
				defer tick.Stop()
				for waiting := false; !waiting; {
					select {
					case err := <-result:
						t.Fatalf("write returned before visibility transaction resolved: %v", err)
					case <-ctx.Done():
						t.Fatal(ctx.Err())
					case <-tick.C:
						if err := tx.QueryRow(ctx, `SELECT EXISTS (
							SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
						)`).Scan(&waiting); err != nil {
							t.Fatal(err)
						}
					}
				}
				if err := tx.Commit(ctx); err != nil {
					t.Fatal(err)
				}
				if err := <-result; !errors.Is(err, store.ErrNotFound) {
					t.Fatalf("write error = %v, want ErrNotFound", err)
				}
				var submissions, samples, after int
				if err := env.pool.QueryRow(ctx, `SELECT
					(SELECT count(*) FROM submissions WHERE problem_id=$1),
					(SELECT count(*) FROM sample_runs WHERE problem_id=$1),
					(SELECT count(*) FROM outbox_events)`, env.problemID).Scan(&submissions, &samples, &after); err != nil {
					t.Fatal(err)
				}
				if submissions != 0 || samples != 0 || after != before {
					t.Fatalf("unexpected writes: submissions=%d samples=%d outbox delta=%d", submissions, samples, after-before)
				}
			})
		}
	}
}
