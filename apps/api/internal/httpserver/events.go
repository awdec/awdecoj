package httpserver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/redisclient"
)

func (s *Server) handleSubmissionEvents(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}

	user, _ := UserFromContext(r.Context())
	initial, err := s.getSubmissionForActor(r.Context(), id, user)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get submission for SSE", err)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		s.internalError(w, r, "response writer does not support flushing", errors.New("missing http.Flusher"))
		return
	}

	rc := http.NewResponseController(w)
	_ = rc.SetWriteDeadline(time.Now().Add(30 * time.Second))

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	initialEvent := toSubmissionEvent(initial)
	if !writeSSEEvent(w, flusher, rc, "status", initialEvent) {
		return
	}
	if initial.Status == "FINISHED" {
		return
	}

	streamCtx, cancelStream := context.WithTimeout(r.Context(), 3*time.Minute)
	defer cancelStream()

	var pubsubCh <-chan string
	if s.redis != nil {
		ch, subErr := s.redis.Subscribe(streamCtx, redisclient.SubmissionChannel(id))
		if subErr == nil {
			pubsubCh = ch
		} else {
			s.logger.Warn("redis subscribe failed; falling back to DB ticker in SSE", "error", subErr)
		}
	}

	dbTicker := time.NewTicker(900 * time.Millisecond)
	defer dbTicker.Stop()

	pingTicker := time.NewTicker(15 * time.Second)
	defer pingTicker.Stop()

	lastStatus := initial.Status
	lastCase := initial.CurrentCase

	for {
		select {
		case <-streamCtx.Done():
			return
		case raw, open := <-pubsubCh:
			if !open {
				pubsubCh = nil
				continue
			}
			var ev redisclient.SubmissionEvent
			if jsonErr := json.Unmarshal([]byte(raw), &ev); jsonErr != nil {
				continue
			}
			if ev.Status == lastStatus && ev.CurrentCase == lastCase && ev.Status != "FINISHED" {
				continue
			}
			lastStatus = ev.Status
			lastCase = ev.CurrentCase
			if !writeSSEEvent(w, flusher, rc, "status", ev) {
				return
			}
			if ev.Status == "FINISHED" || ev.Status == "CANCELLED" {
				return
			}
		case <-dbTicker.C:
			latest, pollErr := s.getSubmissionForActor(streamCtx, id, user)
			if pollErr != nil {
				continue
			}
			if latest.Status == lastStatus && latest.CurrentCase == lastCase && latest.Status != "FINISHED" && latest.Status != "CANCELLED" {
				continue
			}
			lastStatus = latest.Status
			lastCase = latest.CurrentCase
			ev := toSubmissionEvent(latest)
			if !writeSSEEvent(w, flusher, rc, "status", ev) {
				return
			}
			if latest.Status == "FINISHED" || latest.Status == "CANCELLED" {
				return
			}
		case <-pingTicker.C:
			_ = rc.SetWriteDeadline(time.Now().Add(30 * time.Second))
			if _, writeErr := fmt.Fprint(w, ": ping\n\n"); writeErr != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func toSubmissionEvent(sub store.Submission) redisclient.SubmissionEvent {
	var passedCount int32
	if sub.PassedCount != nil {
		passedCount = *sub.PassedCount
	}
	return redisclient.SubmissionEvent{
		SubmissionID: sub.ID,
		Status:       sub.Status,
		Verdict:      sub.Verdict,
		PassedCount:  passedCount,
		TotalCount:   sub.TotalCount,
		CurrentCase:  sub.CurrentCase,
		TimeMs:       sub.TimeMs,
		MemoryKb:     sub.MemoryKb,
	}
}

func writeSSEEvent(
	w http.ResponseWriter,
	flusher http.Flusher,
	rc *http.ResponseController,
	eventName string,
	payload redisclient.SubmissionEvent,
) bool {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return false
	}
	_ = rc.SetWriteDeadline(time.Now().Add(30 * time.Second))
	if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", eventName, encoded); err != nil {
		return false
	}
	flusher.Flush()
	return true
}
