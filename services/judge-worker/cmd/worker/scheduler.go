package main

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/internal/redisclient"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
)

type streamClient interface {
	EnsureStreamGroup(ctx context.Context, stream, group string) error
	XReadGroup(ctx context.Context, stream, group, consumer string, count int) ([]redisclient.StreamMessage, error)
	XAutoClaim(ctx context.Context, stream, group, consumer string, minIdle time.Duration, startID string, count int) ([]redisclient.StreamMessage, string, error)
	XAck(ctx context.Context, stream, group string, ids ...string) (int64, error)
}

// streamScheduler drains Redis Streams according to contest > realtime > rejudge
// priority while capping consecutive high-priority turns so rejudge batches never starve.
type streamScheduler struct {
	client        streamClient
	consumer      string
	minIdle       time.Duration
	highStreak    int
	maxHighStreak int
}

func newStreamScheduler(client streamClient, consumer string, minIdle time.Duration) *streamScheduler {
	if client == nil {
		return nil
	}
	if minIdle <= 0 {
		minIdle = 60 * time.Second
	}
	return &streamScheduler{
		client:        client,
		consumer:      consumer,
		minIdle:       minIdle,
		maxHighStreak: 8,
	}
}

func (s *streamScheduler) Init(ctx context.Context, logger *slog.Logger) {
	if s == nil || s.client == nil {
		return
	}
	for _, stream := range redisclient.AllJudgeStreams {
		if err := s.client.EnsureStreamGroup(ctx, stream, redisclient.WorkerConsumerGroup); err != nil && logger != nil {
			logger.Warn("ensure redis stream group failed; db fallback remains active", "stream", stream, "error", err)
		}
	}
}

// Next polls contest > realtime > rejudge streams, atomically verifies ownership via claimByID,
// and returns the claimed submission along with an ack callback to run after processing.
func (s *streamScheduler) Next(
	ctx context.Context,
	logger *slog.Logger,
	claimByID func(ctx context.Context, id uuid.UUID) (*store.ClaimedSubmission, error),
) (*store.ClaimedSubmission, func()) {
	if s == nil || s.client == nil {
		return nil, nil
	}

	streams := redisclient.AllJudgeStreams
	if s.highStreak >= s.maxHighStreak {
		streams = []string{
			redisclient.StreamRejudge,
			redisclient.StreamContest,
			redisclient.StreamRealtime,
		}
	}

	for _, stream := range streams {
		msg, ok := s.pollOneStream(ctx, logger, stream)
		if !ok {
			continue
		}

		subID, err := uuid.Parse(msg.Fields["submissionId"])
		if err != nil {
			s.ackNow(stream, msg.ID)
			continue
		}

		claimed, claimErr := claimByID(ctx, subID)
		if claimErr != nil {
			if logger != nil {
				logger.Warn("claim stream submission failed", "stream", stream, "submission_id", subID, "error", claimErr)
			}
			continue
		}
		if claimed == nil {
			// Already claimed by another worker or terminal in PostgreSQL.
			s.ackNow(stream, msg.ID)
			continue
		}

		if stream == redisclient.StreamRejudge {
			s.highStreak = 0
		} else {
			s.highStreak++
		}
		capturedStream := stream
		capturedID := msg.ID
		return claimed, func() {
			s.ackNow(capturedStream, capturedID)
		}
	}

	return nil, nil
}

func (s *streamScheduler) pollOneStream(ctx context.Context, logger *slog.Logger, stream string) (redisclient.StreamMessage, bool) {
	read := func() ([]redisclient.StreamMessage, error) {
		return s.client.XReadGroup(ctx, stream, redisclient.WorkerConsumerGroup, s.consumer, 1)
	}
	msgs, err := read()
	if err != nil {
		if strings.Contains(err.Error(), "NOGROUP") {
			// Redis restarted or dropped the stream after startup: recreate the consumer group and read
			// again, otherwise every poll fails and the worker silently stays on the DB fallback path.
			if groupErr := s.client.EnsureStreamGroup(ctx, stream, redisclient.WorkerConsumerGroup); groupErr != nil && logger != nil {
				logger.Warn("recreate redis stream group failed; db fallback remains active", "stream", stream, "error", groupErr)
			} else if groupErr == nil {
				msgs, err = read()
			}
		}
		if err != nil {
			if logger != nil && ctx.Err() == nil {
				logger.Warn("xreadgroup failed", "stream", stream, "error", err)
			}
			return redisclient.StreamMessage{}, false
		}
	}
	if len(msgs) > 0 {
		return msgs[0], true
	}

	reclaimed, _, err := s.client.XAutoClaim(ctx, stream, redisclient.WorkerConsumerGroup, s.consumer, s.minIdle, "0-0", 1)
	if err != nil {
		if logger != nil && ctx.Err() == nil {
			logger.Warn("xautoclaim failed", "stream", stream, "error", err)
		}
		return redisclient.StreamMessage{}, false
	}
	if len(reclaimed) > 0 {
		return reclaimed[0], true
	}
	return redisclient.StreamMessage{}, false
}

func (s *streamScheduler) ackNow(stream, msgID string) {
	ackCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, _ = s.client.XAck(ackCtx, stream, redisclient.WorkerConsumerGroup, msgID)
}
