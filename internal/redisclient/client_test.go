package redisclient

import (
	"context"
	"testing"
	"time"
)

func TestClientFixedWindowAndPubSub(t *testing.T) {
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

	if err := client.Ping(ctx); err != nil {
		t.Fatalf("Ping: %v", err)
	}

	allowed1, _, err := client.FixedWindowAllow(ctx, "rate:ip:127.0.0.1", 2, time.Minute)
	if err != nil || !allowed1 {
		t.Fatalf("hit 1 = (%v, %v)", allowed1, err)
	}
	allowed2, _, err := client.FixedWindowAllow(ctx, "rate:ip:127.0.0.1", 2, time.Minute)
	if err != nil || !allowed2 {
		t.Fatalf("hit 2 = (%v, %v)", allowed2, err)
	}
	allowed3, retry, err := client.FixedWindowAllow(ctx, "rate:ip:127.0.0.1", 2, time.Minute)
	if err != nil || allowed3 || retry <= 0 {
		t.Fatalf("hit 3 = (allowed=%v retry=%v err=%v), want blocked", allowed3, retry, err)
	}

	subCtx, cancelSub := context.WithCancel(ctx)
	defer cancelSub()

	ch, err := client.Subscribe(subCtx, "oj:submission:test")
	if err != nil {
		t.Fatalf("Subscribe: %v", err)
	}

	if err := client.Publish(ctx, "oj:submission:test", `{"status":"RUNNING"}`); err != nil {
		t.Fatalf("Publish: %v", err)
	}

	select {
	case msg := <-ch:
		if msg != `{"status":"RUNNING"}` {
			t.Fatalf("msg = %q", msg)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for pubsub message")
	}
}
