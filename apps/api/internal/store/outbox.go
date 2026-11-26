package store

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/internal/redisclient"
)

// OutboxStore hands unpublished outbox events to the relay under row locks and prunes old rows.
type OutboxStore interface {
	PublishOutboxEvents(ctx context.Context, limit int32, publish func(context.Context, OutboxEvent) error) (int, error)
	PurgePublishedOutbox(ctx context.Context, olderThan time.Duration) (int64, error)
}

// StreamPublisher appends outbox messages to named Redis Streams.
type StreamPublisher interface {
	XAdd(ctx context.Context, stream string, maxLen int64, fields map[string]string) (string, error)
}

// OutboxRelay asynchronously drains outbox_events and publishes them to Redis Streams.
// PostgreSQL rows remain authoritative so temporary Redis outages self-heal automatically.
type OutboxRelay struct {
	store         OutboxStore
	publisher     StreamPublisher
	logger        *slog.Logger
	wakeCh        chan struct{}
	interval      time.Duration
	batchSize     int32
	streamMax     int64
	retention     time.Duration
	purgeInterval time.Duration
	purgeMu       sync.Mutex
	lastPurge     time.Time
}

// NewOutboxRelay builds a relay draining outbox_events every 300ms or immediately on Notify.
// Published events are kept for one hour (for diagnostics) and then deleted so the table stays bounded.
func NewOutboxRelay(store OutboxStore, publisher StreamPublisher, logger *slog.Logger) *OutboxRelay {
	if logger == nil {
		logger = slog.Default()
	}
	return &OutboxRelay{
		store:         store,
		publisher:     publisher,
		logger:        logger,
		wakeCh:        make(chan struct{}, 1),
		interval:      300 * time.Millisecond,
		batchSize:     64,
		streamMax:     100_000,
		retention:     time.Hour,
		purgeInterval: 10 * time.Minute,
	}
}

// Notify wakes the background loop to publish newly committed events without waiting.
func (r *OutboxRelay) Notify() {
	if r == nil {
		return
	}
	select {
	case r.wakeCh <- struct{}{}:
	default:
	}
}

// Run polls and publishes outbox events until ctx is canceled.
func (r *OutboxRelay) Run(ctx context.Context) {
	if r == nil || r.store == nil || r.publisher == nil {
		return
	}
	ticker := time.NewTicker(r.interval)
	defer ticker.Stop()

	for {
		if _, err := r.FlushOnce(ctx); err != nil && ctx.Err() == nil {
			r.logger.Warn("outbox relay publish failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-r.wakeCh:
		case <-ticker.C:
		}
	}
}

// FlushOnce publishes up to batchSize pending outbox rows per round until none are left, then prunes
// expired published rows. The row locks are held across XADD, so parallel relays never duplicate work.
func (r *OutboxRelay) FlushOnce(ctx context.Context) (int, error) {
	if r == nil || r.store == nil {
		return 0, nil
	}

	publishedTotal := 0
	for {
		published, err := r.store.PublishOutboxEvents(ctx, r.batchSize, r.publishEvent)
		publishedTotal += published
		if err != nil {
			r.purgeExpired(ctx)
			return publishedTotal, err
		}
		if published < int(r.batchSize) {
			break
		}
	}

	r.purgeExpired(ctx)
	return publishedTotal, nil
}

func (r *OutboxRelay) publishEvent(ctx context.Context, ev OutboxEvent) error {
	var payload struct {
		SubmissionID string `json:"submissionId"`
		Priority     string `json:"priority"`
	}
	_ = json.Unmarshal(ev.Payload, &payload)
	fields := map[string]string{
		"submissionId": payload.SubmissionID,
		"priority":     payload.Priority,
		"eventId":      fmt.Sprintf("%d", ev.ID),
	}
	if _, err := r.publisher.XAdd(ctx, ev.Topic, r.streamMax, fields); err != nil {
		return err
	}
	return nil
}

// purgeExpired deletes published rows past the retention window; it runs at most once per
// purgeInterval so the hot publish path does not scan the table on every tick.
func (r *OutboxRelay) purgeExpired(ctx context.Context) {
	r.purgeMu.Lock()
	if time.Since(r.lastPurge) < r.purgeInterval {
		r.purgeMu.Unlock()
		return
	}
	r.lastPurge = time.Now()
	r.purgeMu.Unlock()
	purgeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	deleted, err := r.store.PurgePublishedOutbox(purgeCtx, r.retention)
	if err != nil {
		if ctx.Err() == nil {
			r.logger.Warn("outbox relay purge failed", "error", err)
		}
		return
	}
	if deleted > 0 {
		r.logger.Info("outbox relay purged published events", "deleted", deleted)
	}
}

func buildSubmissionOutboxPayload(submissionID uuid.UUID, priority string) ([]byte, error) {
	return json.Marshal(struct {
		SubmissionID string `json:"submissionId"`
		Priority     string `json:"priority"`
	}{
		SubmissionID: submissionID.String(),
		Priority:     priority,
	})
}

func outboxTopicForPriority(priority string) string {
	return redisclient.StreamForPriority(priority)
}
