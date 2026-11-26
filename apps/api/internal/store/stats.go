package store

import (
	"context"
	"fmt"
	"time"
)

// JudgeActivityBucket holds finished and accepted counts for one clock-aligned hour.
type JudgeActivityBucket struct {
	Hour     time.Time
	Finished int64
	Accepted int64
}

// JudgeActivityStats describes site-wide judging throughput over a fixed hourly window.
type JudgeActivityStats struct {
	WindowHours int
	Queued      int64
	Buckets     []JudgeActivityBucket
}

// JudgeActivity returns the last windowHours hours with zero-filled buckets so callers can plot a
// continuous pulse without having to fill gaps themselves.
func (p *Postgres) JudgeActivity(ctx context.Context, windowHours int) (JudgeActivityStats, error) {
	if windowHours <= 0 {
		windowHours = 24
	}
	rows, err := p.q.CountJudgeActivityByHour(ctx, int32(windowHours-1))
	if err != nil {
		return JudgeActivityStats{}, fmt.Errorf("count judge activity: %w", err)
	}
	byHour := make(map[int64]JudgeActivityBucket, len(rows))
	for _, row := range rows {
		hour := row.Bucket.Time.Truncate(time.Hour)
		byHour[hour.Unix()] = JudgeActivityBucket{Hour: hour, Finished: row.Finished, Accepted: row.Accepted}
	}

	queued, err := p.q.CountQueuedSubmissions(ctx)
	if err != nil {
		return JudgeActivityStats{}, fmt.Errorf("count queued submissions: %w", err)
	}

	// The window covers windowHours buckets ending at the current (incomplete) hour.
	start := time.Now().Truncate(time.Hour).Add(-time.Duration(windowHours-1) * time.Hour)
	buckets := make([]JudgeActivityBucket, 0, windowHours)
	for i := range windowHours {
		hour := start.Add(time.Duration(i) * time.Hour)
		buckets = append(buckets, JudgeActivityBucket{
			Hour:     hour,
			Finished: byHour[hour.Unix()].Finished,
			Accepted: byHour[hour.Unix()].Accepted,
		})
	}
	return JudgeActivityStats{WindowHours: windowHours, Queued: queued, Buckets: buckets}, nil
}
