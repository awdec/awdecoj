package main

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/internal/redisclient"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
)

func TestStreamSchedulerPriorityAndAntiStarvation(t *testing.T) {
	srv, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer srv.Close()

	client, err := redisclient.New(srv.URL())
	if err != nil {
		t.Fatalf("new redis client: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	sched := newStreamScheduler(client, "worker-1", 30*time.Second)
	sched.Init(ctx, slog.Default())

	rejudgeID := uuid.New()
	realtimeID := uuid.New()
	contestID := uuid.New()

	_, _ = client.XAdd(ctx, redisclient.StreamRejudge, 100, map[string]string{"submissionId": rejudgeID.String()})
	_, _ = client.XAdd(ctx, redisclient.StreamRealtime, 100, map[string]string{"submissionId": realtimeID.String()})
	_, _ = client.XAdd(ctx, redisclient.StreamContest, 100, map[string]string{"submissionId": contestID.String()})

	claimStub := func(_ context.Context, id uuid.UUID) (*store.ClaimedSubmission, error) {
		return &store.ClaimedSubmission{ID: id}, nil
	}

	var order []uuid.UUID
	for range 3 {
		claimed, ack := sched.Next(ctx, slog.Default(), claimStub)
		if claimed == nil {
			t.Fatal("expected claimed submission from stream")
		}
		order = append(order, claimed.ID)
		ack()
	}

	if order[0] != contestID || order[1] != realtimeID || order[2] != rejudgeID {
		t.Fatalf("dequeue order = %v, want [contest=%s realtime=%s rejudge=%s]", order, contestID, realtimeID, rejudgeID)
	}

	// Enqueue continuous high-priority burst plus one rejudge item to verify anti-starvation.
	starveRejudge := uuid.New()
	_, _ = client.XAdd(ctx, redisclient.StreamRejudge, 100, map[string]string{"submissionId": starveRejudge.String()})
	for range 10 {
		id := uuid.New()
		_, _ = client.XAdd(ctx, redisclient.StreamRealtime, 100, map[string]string{"submissionId": id.String()})
	}

	sawRejudgeAt := -1
	for i := range 11 {
		claimed, ack := sched.Next(ctx, slog.Default(), claimStub)
		if claimed == nil {
			t.Fatalf("step %d: nil claim", i)
		}
		if claimed.ID == starveRejudge {
			sawRejudgeAt = i
		}
		ack()
	}
	if sawRejudgeAt < 0 || sawRejudgeAt > 8 {
		t.Fatalf("rejudge scheduled at position %d, expected <= 8 (anti-starvation cap)", sawRejudgeAt)
	}
}

// A Redis restart or data loss drops the consumer group; the scheduler must recreate it instead of
// failing every poll and relying on the DB fallback forever.
func TestStreamSchedulerRecreatesMissingConsumerGroup(t *testing.T) {
	srv, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer srv.Close()

	client, err := redisclient.New(srv.URL())
	if err != nil {
		t.Fatalf("new redis client: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	id := uuid.New()
	if _, err := client.XAdd(ctx, redisclient.StreamRealtime, 100, map[string]string{"submissionId": id.String()}); err != nil {
		t.Fatal(err)
	}

	// Deliberately skip Init: no consumer group exists on the stream.
	sched := newStreamScheduler(client, "worker-recovery", 30*time.Second)
	claimed, ack := sched.Next(ctx, slog.Default(), func(_ context.Context, got uuid.UUID) (*store.ClaimedSubmission, error) {
		if got != id {
			t.Fatalf("claimed %s, want %s", got, id)
		}
		return &store.ClaimedSubmission{ID: got}, nil
	})
	if claimed == nil || claimed.ID != id {
		t.Fatalf("scheduler did not recover after NOGROUP: claimed = %+v", claimed)
	}
	ack()
}
