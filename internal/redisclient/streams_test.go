package redisclient

import (
	"context"
	"testing"
	"time"
)

func TestClientStreamsLifecycle(t *testing.T) {
	srv, err := StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer srv.Close()

	client, err := New(srv.URL())
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// EnsureStreamGroup should be idempotent across repeated calls.
	if err := client.EnsureStreamGroup(ctx, StreamRealtime, WorkerConsumerGroup); err != nil {
		t.Fatalf("EnsureStreamGroup 1: %v", err)
	}
	if err := client.EnsureStreamGroup(ctx, StreamRealtime, WorkerConsumerGroup); err != nil {
		t.Fatalf("EnsureStreamGroup 2: %v", err)
	}

	id1, err := client.XAdd(ctx, StreamRealtime, 1000, map[string]string{
		"submissionId": "sub-1",
		"priority":     "realtime",
	})
	if err != nil || id1 == "" {
		t.Fatalf("XAdd: id=%q err=%v", id1, err)
	}

	msgs, err := client.XReadGroup(ctx, StreamRealtime, WorkerConsumerGroup, "worker-a", 1)
	if err != nil || len(msgs) != 1 || msgs[0].Fields["submissionId"] != "sub-1" {
		t.Fatalf("XReadGroup = %+v, err=%v", msgs, err)
	}

	stats, err := client.StreamStats(ctx, StreamRealtime, WorkerConsumerGroup)
	if err != nil {
		t.Fatalf("StreamStats: %v", err)
	}
	if stats.Length != 1 || stats.Pending != 1 {
		t.Fatalf("stats = %+v, want length=1 pending=1", stats)
	}

	time.Sleep(15 * time.Millisecond)
	reclaimed, _, err := client.XAutoClaim(ctx, StreamRealtime, WorkerConsumerGroup, "worker-b", 5*time.Millisecond, "0-0", 1)
	if err != nil || len(reclaimed) != 1 || reclaimed[0].ID != id1 {
		t.Fatalf("XAutoClaim = %+v, err=%v", reclaimed, err)
	}

	acked, err := client.XAck(ctx, StreamRealtime, WorkerConsumerGroup, id1)
	if err != nil || acked != 1 {
		t.Fatalf("XAck = (%d, %v)", acked, err)
	}

	after, err := client.StreamStats(ctx, StreamRealtime, WorkerConsumerGroup)
	if err != nil {
		t.Fatalf("StreamStats after ack: %v", err)
	}
	if after.Pending != 0 {
		t.Fatalf("pending after ack = %d, want 0", after.Pending)
	}
}
