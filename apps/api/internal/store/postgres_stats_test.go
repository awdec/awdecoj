package store_test

import (
	"context"
	"testing"
)

func TestPostgresJudgeActivityBuckets(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)
	now := env.submit(ctx, t)
	earlier := env.submit(ctx, t)
	env.judge(ctx, t, now.ID, "AC")
	env.judge(ctx, t, earlier.ID, "WA")
	// Move one finished submission three hours back and make it an accepted one.
	if _, err := env.pool.Exec(ctx, "UPDATE submissions SET finished_at = date_trunc('hour', now()) - interval '3 hours', verdict = 'AC' WHERE id = $1", earlier.ID); err != nil {
		t.Fatal(err)
	}
	env.submit(ctx, t) // stays PENDING and must only be counted as queued

	stats, err := env.apiStore.JudgeActivity(ctx, 24)
	if err != nil {
		t.Fatal(err)
	}
	if stats.WindowHours != 24 || len(stats.Buckets) != 24 {
		t.Fatalf("window = %d buckets = %d, want 24", stats.WindowHours, len(stats.Buckets))
	}
	if stats.Queued != 1 {
		t.Fatalf("queued = %d, want 1", stats.Queued)
	}

	var finished, accepted int64
	for _, b := range stats.Buckets {
		finished += b.Finished
		accepted += b.Accepted
	}
	if finished != 2 || accepted != 2 {
		t.Fatalf("totals over 24h = (%d finished, %d accepted), want (2, 2)", finished, accepted)
	}
	threeHoursAgo := stats.Buckets[len(stats.Buckets)-4]
	if threeHoursAgo.Finished != 1 || threeHoursAgo.Accepted != 1 {
		t.Fatalf("bucket 3h ago = %+v, want 1 finished / 1 accepted", threeHoursAgo)
	}
	if stats.Buckets[len(stats.Buckets)-1].Finished != 1 {
		t.Fatalf("current hour bucket = %+v, want 1 finished", stats.Buckets[len(stats.Buckets)-1])
	}

	short, err := env.apiStore.JudgeActivity(ctx, 0)
	if err != nil || short.WindowHours != 24 {
		t.Fatalf("windowHours 0 must fall back to 24, got (%d, %v)", short.WindowHours, err)
	}
}
