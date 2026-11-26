package store

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/internal/redisclient"
)

// fakeOutboxStore mimics the PostgreSQL relay contract: a batch is handed out under a lock and the
// events delivered in that batch are marked published before the next batch can be claimed.
type fakeOutboxStore struct {
	mu        sync.Mutex
	events    []OutboxEvent
	published map[int64]bool
}

func (f *fakeOutboxStore) PublishOutboxEvents(ctx context.Context, limit int32, publish func(context.Context, OutboxEvent) error) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.published == nil {
		f.published = map[int64]bool{}
	}
	batch := make([]OutboxEvent, 0, limit)
	for _, ev := range f.events {
		if f.published[ev.ID] {
			continue
		}
		batch = append(batch, ev)
		if int32(len(batch)) == limit {
			break
		}
	}
	delivered := 0
	for _, ev := range batch {
		if err := publish(ctx, ev); err != nil {
			return delivered, err
		}
		f.published[ev.ID] = true
		delivered++
	}
	return delivered, nil
}

func (f *fakeOutboxStore) PurgePublishedOutbox(context.Context, time.Duration) (int64, error) {
	return 0, nil
}

func TestOutboxRelayPublishesToRedisStreams(t *testing.T) {
	srv, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer srv.Close()

	client, err := redisclient.New(srv.URL())
	if err != nil {
		t.Fatalf("new redis client: %v", err)
	}

	const total = 150 // more than one relay batch (64)
	events := make([]OutboxEvent, 0, total)
	for i := range total {
		id := uuid.New()
		priority := "realtime"
		if i%3 == 0 {
			priority = "rejudge"
		}
		payload, _ := buildSubmissionOutboxPayload(id, priority)
		events = append(events, OutboxEvent{ID: int64(i + 1), Topic: redisclient.StreamForPriority(priority), Payload: payload, CreatedAt: time.Now()})
	}
	mem := &fakeOutboxStore{events: events}

	relay := NewOutboxRelay(mem, client, nil)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Two relays draining the same store must deliver every event exactly once.
	var wg sync.WaitGroup
	counts := make([]int, 2)
	for i := range 2 {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			n, err := relay.FlushOnce(ctx)
			if err != nil {
				t.Errorf("relay %d: %v", idx, err)
			}
			counts[idx] = n
		}(i)
	}
	wg.Wait()

	if counts[0]+counts[1] != total {
		t.Fatalf("relays published %d events in total, want %d", counts[0]+counts[1], total)
	}
	realtime, rejudge := 0, 0
	for i := range total {
		if i%3 == 0 {
			rejudge++
		} else {
			realtime++
		}
	}
	rtStats, err := client.StreamStats(ctx, redisclient.StreamRealtime, "")
	if err != nil || rtStats.Length != int64(realtime) {
		t.Fatalf("realtime stats = (%+v, %v), want len=%d", rtStats, err, realtime)
	}
	rjStats, err := client.StreamStats(ctx, redisclient.StreamRejudge, "")
	if err != nil || rjStats.Length != int64(rejudge) {
		t.Fatalf("rejudge stats = (%+v, %v), want len=%d", rjStats, err, rejudge)
	}
}

func TestOutboxRelayStopsAtFirstPublishFailure(t *testing.T) {
	failing := &failingPublisher{failOn: 2}
	mem := &fakeOutboxStore{events: []OutboxEvent{
		{ID: 1, Topic: redisclient.StreamRealtime, Payload: []byte(`{"submissionId":"a","priority":"realtime"}`)},
		{ID: 2, Topic: redisclient.StreamRealtime, Payload: []byte(`{"submissionId":"b","priority":"realtime"}`)},
		{ID: 3, Topic: redisclient.StreamRealtime, Payload: []byte(`{"submissionId":"c","priority":"realtime"}`)},
	}}
	relay := NewOutboxRelay(mem, failing, nil)

	n, err := relay.FlushOnce(context.Background())
	if err == nil || n != 1 {
		t.Fatalf("FlushOnce = (%d, %v), want (1, error)", n, err)
	}
	if len(mem.published) != 1 || !mem.published[1] {
		t.Fatalf("published = %v, want only event 1", mem.published)
	}
}

type failingPublisher struct {
	calls  int
	failOn int
}

func (f *failingPublisher) XAdd(context.Context, string, int64, map[string]string) (string, error) {
	f.calls++
	if f.calls == f.failOn {
		return "", errors.New("redis unavailable")
	}
	return "1-0", nil
}
