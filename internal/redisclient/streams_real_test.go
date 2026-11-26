package redisclient

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"testing"
	"time"
)

func TestRealRedisStreamsLifecycle(t *testing.T) {
	redisURL := os.Getenv("TEST_REDIS_URL")
	if redisURL == "" {
		if os.Getenv("REQUIRE_REDIS_TESTS") != "1" {
			t.Skip("set REQUIRE_REDIS_TESTS=1 or TEST_REDIS_URL to run real Redis Streams tests")
		}
		redisURL = "redis://127.0.0.1:6379/0"
	}

	client, err := New(redisURL)
	if err != nil {
		t.Fatalf("New(%s): %v", redisURL, err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var suffix [4]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	stream := "test:judge:stream:" + hex.EncodeToString(suffix[:])
	group := "test-group-" + hex.EncodeToString(suffix[:])
	t.Cleanup(func() {
		conn, _, err := client.dial(context.Background())
		if err == nil {
			_, _ = fmt.Fprintf(conn, "*2\r\n$3\r\nDEL\r\n$%d\r\n%s\r\n", len(stream), stream)
			_ = conn.Close()
		}
	})

	if err := client.Ping(ctx); err != nil {
		t.Fatalf("Ping real Redis: %v", err)
	}

	if err := client.EnsureStreamGroup(ctx, stream, group); err != nil {
		t.Fatalf("EnsureStreamGroup 1: %v", err)
	}
	if err := client.EnsureStreamGroup(ctx, stream, group); err != nil {
		t.Fatalf("EnsureStreamGroup 2 (idempotent): %v", err)
	}

	id1, err := client.XAdd(ctx, stream, 1000, map[string]string{
		"submissionId": "real-sub-1",
		"priority":     "realtime",
	})
	if err != nil || id1 == "" {
		t.Fatalf("XAdd: id=%q err=%v", id1, err)
	}

	msgs, err := client.XReadGroup(ctx, stream, group, "worker-a", 1)
	if err != nil || len(msgs) != 1 || msgs[0].Fields["submissionId"] != "real-sub-1" {
		t.Fatalf("XReadGroup = %+v, err=%v", msgs, err)
	}

	stats, err := client.StreamStats(ctx, stream, group)
	if err != nil {
		t.Fatalf("StreamStats: %v", err)
	}
	if stats.Length != 1 || stats.Pending != 1 {
		t.Fatalf("stats = %+v, want length=1 pending=1", stats)
	}

	time.Sleep(25 * time.Millisecond)
	reclaimed, _, err := client.XAutoClaim(ctx, stream, group, "worker-b", 10*time.Millisecond, "0-0", 1)
	if err != nil || len(reclaimed) != 1 || reclaimed[0].ID != id1 {
		t.Fatalf("XAutoClaim = %+v, err=%v", reclaimed, err)
	}

	acked, err := client.XAck(ctx, stream, group, id1)
	if err != nil || acked != 1 {
		t.Fatalf("XAck = (%d, %v)", acked, err)
	}

	after, err := client.StreamStats(ctx, stream, group)
	if err != nil {
		t.Fatalf("StreamStats after ack: %v", err)
	}
	if after.Pending != 0 {
		t.Fatalf("pending after ack = %d, want 0", after.Pending)
	}
}
