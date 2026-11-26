package httpserver

import (
	"net/http"
	"time"
)

type judgeActivityBucketResponse struct {
	Hour     time.Time `json:"hour"`
	Finished int64     `json:"finished"`
	Accepted int64     `json:"accepted"`
}

type judgeActivityResponse struct {
	// WindowHours is the fixed width of the hourly window; Buckets always has exactly this many
	// entries so the home page can draw a continuous pulse.
	WindowHours int                           `json:"windowHours"`
	Queued      int64                         `json:"queued"`
	GeneratedAt time.Time                     `json:"generatedAt"`
	Buckets     []judgeActivityBucketResponse `json:"buckets"`
}

// judgeActivityWindowHours matches the 24-hour pulse shown on the training overview.
const judgeActivityWindowHours = 24

func (s *Server) handleGetJudgeActivity(w http.ResponseWriter, r *http.Request) {
	stats, err := s.store.JudgeActivity(r.Context(), judgeActivityWindowHours)
	if err != nil {
		s.internalError(w, r, "get judge activity", err)
		return
	}

	buckets := make([]judgeActivityBucketResponse, 0, len(stats.Buckets))
	for _, b := range stats.Buckets {
		buckets = append(buckets, judgeActivityBucketResponse{
			Hour:     b.Hour.UTC(),
			Finished: b.Finished,
			Accepted: b.Accepted,
		})
	}
	w.Header().Set("Cache-Control", "private, max-age=30")
	writeJSON(w, http.StatusOK, judgeActivityResponse{
		WindowHours: stats.WindowHours,
		Queued:      stats.Queued,
		GeneratedAt: time.Now().UTC(),
		Buckets:     buckets,
	})
}
