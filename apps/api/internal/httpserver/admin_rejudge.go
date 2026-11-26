package httpserver

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/redisclient"
)

type rejudgeSubmissionResponse struct {
	SubmissionID  uuid.UUID `json:"submissionId"`
	Status        string    `json:"status"`
	QueuePriority string    `json:"queuePriority"`
	AttemptSeq    int32     `json:"attemptSeq"`
}

type cancelSubmissionResponse struct {
	ID     uuid.UUID `json:"id"`
	Status string    `json:"status"`
}

type judgeAttemptResponse struct {
	ID              uuid.UUID                      `json:"id"`
	SubmissionID    uuid.UUID                      `json:"submissionId"`
	AttemptNo       int32                          `json:"attemptNo"`
	TriggerReason   string                         `json:"triggerReason"`
	RejudgeBatchID  *uuid.UUID                     `json:"rejudgeBatchId"`
	TestSetID       *uuid.UUID                     `json:"testsetId"`
	WorkerID        string                         `json:"workerId"`
	Verdict         *string                        `json:"verdict"`
	PassedCount     int32                          `json:"passedCount"`
	TotalCount      int32                          `json:"totalCount"`
	TimeMs          *int32                         `json:"timeMs"`
	MemoryKb        *int32                         `json:"memoryKb"`
	CompileLog      *string                        `json:"compileLog"`
	JudgeEnvVersion *string                        `json:"judgeEnvVersion"`
	CheckerType     string                         `json:"checkerType"`
	CheckerConfig   store.CheckerConfig            `json:"checkerConfig"`
	TestResults     []submissionTestResultResponse `json:"testResults"`
	StartedAt       time.Time                      `json:"startedAt"`
	FinishedAt      *time.Time                     `json:"finishedAt"`
}

type judgeAttemptListResponse struct {
	SubmissionID uuid.UUID              `json:"submissionId"`
	Items        []judgeAttemptResponse `json:"items"`
}

type rejudgeBatchResponse struct {
	ID             uuid.UUID  `json:"id"`
	ProblemID      *int64     `json:"problemId"`
	ProblemCode    string     `json:"problemCode"`
	ProblemTitle   string     `json:"problemTitle"`
	TestSetID      *uuid.UUID `json:"testsetId"`
	RequestedBy    uuid.UUID  `json:"requestedBy"`
	TotalCount     int32      `json:"totalCount"`
	CompletedCount int32      `json:"completedCount"`
	Status         string     `json:"status"`
	CreatedAt      time.Time  `json:"createdAt"`
	FinishedAt     *time.Time `json:"finishedAt"`
}

type rejudgeBatchListResponse struct {
	Items      []rejudgeBatchResponse `json:"items"`
	Page       int                    `json:"page"`
	PageSize   int                    `json:"pageSize"`
	Total      int                    `json:"total"`
	TotalPages int                    `json:"totalPages"`
}

type queueOverviewResponse struct {
	OutboxUnpublished int64                     `json:"outboxUnpublished"`
	ExpiredLeases     int64                     `json:"expiredLeases"`
	RedisAvailable    bool                      `json:"redisAvailable"`
	StatusCounts      store.QueueStatusCounts   `json:"statusCounts"`
	PriorityCounts    store.QueuePriorityCounts `json:"priorityCounts"`
	Streams           []redisclient.StreamStats `json:"streams"`
	RecentBatches     []rejudgeBatchResponse    `json:"recentBatches"`
	SampledAt         time.Time                 `json:"sampledAt"`
}

func (s *Server) handleRejudgeAdminSubmission(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}

	res, err := s.store.RejudgeSubmission(r.Context(), id)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	case errors.Is(err, store.ErrMissingActiveTestSet):
		writeError(w, http.StatusBadRequest, "missing_active_testset", err.Error())
		return
	case errors.Is(err, store.ErrConflict):
		writeError(w, http.StatusConflict, "submission_busy", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "rejudge submission", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.submission_rejudged", "submission", id.String(), map[string]any{
		"queuePriority": res.QueuePriority,
		"attemptSeq":    res.AttemptSeq,
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusAccepted, rejudgeSubmissionResponse{
		SubmissionID:  res.SubmissionID,
		Status:        res.Status,
		QueuePriority: res.QueuePriority,
		AttemptSeq:    res.AttemptSeq,
	})
}

func (s *Server) handleCancelAdminSubmission(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}

	res, err := s.store.CancelSubmission(r.Context(), id)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	case errors.Is(err, store.ErrConflict):
		writeError(w, http.StatusConflict, "submission_terminal", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "cancel submission", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.submission_cancelled", "submission", id.String(), nil)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, cancelSubmissionResponse{
		ID:     res.ID,
		Status: res.Status,
	})
}

func (s *Server) handleListAdminSubmissionAttempts(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}

	attempts, err := s.store.ListSubmissionAttempts(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "list submission attempts", err)
		return
	}

	items := make([]judgeAttemptResponse, 0, len(attempts))
	for _, att := range attempts {
		trs := make([]submissionTestResultResponse, 0, len(att.TestResults))
		for _, tr := range att.TestResults {
			trs = append(trs, submissionTestResultResponse{
				Ordinal:  tr.Ordinal,
				IsSample: tr.IsSample,
				Verdict:  tr.Verdict,
				TimeMs:   tr.TimeMs,
				MemoryKb: tr.MemoryKb,
			})
		}
		items = append(items, judgeAttemptResponse{
			ID:              att.ID,
			SubmissionID:    att.SubmissionID,
			AttemptNo:       att.AttemptNo,
			TriggerReason:   att.TriggerReason,
			RejudgeBatchID:  att.RejudgeBatchID,
			TestSetID:       att.TestSetID,
			WorkerID:        att.WorkerID,
			Verdict:         att.Verdict,
			PassedCount:     att.PassedCount,
			TotalCount:      att.TotalCount,
			TimeMs:          att.TimeMs,
			MemoryKb:        att.MemoryKb,
			CompileLog:      att.CompileLog,
			JudgeEnvVersion: att.JudgeEnvVersion,
			CheckerType:     att.CheckerType,
			CheckerConfig:   att.CheckerConfig,
			TestResults:     trs,
			StartedAt:       att.StartedAt,
			FinishedAt:      att.FinishedAt,
		})
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, judgeAttemptListResponse{
		SubmissionID: id,
		Items:        items,
	})
}

func (s *Server) handleRejudgeAdminProblem(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	problemID, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	batch, err := s.store.RejudgeProblem(r.Context(), problemID, actor.ID)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	case errors.Is(err, store.ErrMissingActiveTestSet):
		writeError(w, http.StatusBadRequest, "missing_active_testset", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "rejudge problem", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.problem_rejudged", "problem", strconv.FormatInt(problemID, 10), map[string]any{
		"batchId":    batch.ID.String(),
		"totalCount": batch.TotalCount,
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusAccepted, toRejudgeBatchResponse(batch))
}

func (s *Server) handleListAdminRejudgeBatches(w http.ResponseWriter, r *http.Request) {
	page, err := intQuery(r, "page", 1, 1, 1_000_000)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page", err.Error())
		return
	}
	pageSize, err := intQuery(r, "pageSize", defaultPageSize, 1, maxPageSize)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page_size", err.Error())
		return
	}

	res, err := s.store.ListRejudgeBatches(r.Context(), page, pageSize)
	if err != nil {
		s.internalError(w, r, "list rejudge batches", err)
		return
	}

	items := make([]rejudgeBatchResponse, 0, len(res.Items))
	for _, batch := range res.Items {
		items = append(items, toRejudgeBatchResponse(batch))
	}
	totalPages := 1
	if res.Total > 0 {
		totalPages = (res.Total + pageSize - 1) / pageSize
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, rejudgeBatchListResponse{
		Items:      items,
		Page:       page,
		PageSize:   pageSize,
		Total:      res.Total,
		TotalPages: totalPages,
	})
}

func (s *Server) handleGetAdminRejudgeBatch(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "rejudge batch not found")
		return
	}

	batch, err := s.store.GetRejudgeBatch(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "rejudge batch not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get rejudge batch", err)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toRejudgeBatchResponse(batch))
}

func (s *Server) handleGetAdminQueueOverview(w http.ResponseWriter, r *http.Request) {
	overview, err := s.store.GetQueueOverviewDB(r.Context())
	if err != nil {
		s.internalError(w, r, "get queue overview", err)
		return
	}
	batchesRes, err := s.store.ListRejudgeBatches(r.Context(), 1, 5)
	if err != nil {
		s.internalError(w, r, "list recent rejudge batches", err)
		return
	}
	recentBatches := make([]rejudgeBatchResponse, 0, len(batchesRes.Items))
	for _, b := range batchesRes.Items {
		recentBatches = append(recentBatches, toRejudgeBatchResponse(b))
	}

	redisAvailable := false
	streams := make([]redisclient.StreamStats, 0, len(redisclient.AllJudgeStreams))
	if s.redis != nil {
		redisCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		redisOK := true
		for _, streamName := range redisclient.AllJudgeStreams {
			stats, statErr := s.redis.StreamStats(redisCtx, streamName, redisclient.WorkerConsumerGroup)
			if statErr != nil {
				redisOK = false
				streams = append(streams, redisclient.StreamStats{Stream: streamName})
				continue
			}
			streams = append(streams, stats)
		}
		redisAvailable = redisOK
	} else {
		for _, streamName := range redisclient.AllJudgeStreams {
			streams = append(streams, redisclient.StreamStats{Stream: streamName})
		}
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, queueOverviewResponse{
		OutboxUnpublished: overview.OutboxUnpublished,
		ExpiredLeases:     overview.ExpiredLeases,
		RedisAvailable:    redisAvailable,
		StatusCounts:      overview.StatusCounts,
		PriorityCounts:    overview.PriorityCounts,
		Streams:           streams,
		RecentBatches:     recentBatches,
		SampledAt:         time.Now().UTC(),
	})
}

func toRejudgeBatchResponse(batch store.RejudgeBatch) rejudgeBatchResponse {
	return rejudgeBatchResponse{
		ID:             batch.ID,
		ProblemID:      batch.ProblemID,
		ProblemCode:    batch.ProblemCode,
		ProblemTitle:   batch.ProblemTitle,
		TestSetID:      batch.TestSetID,
		RequestedBy:    batch.RequestedBy,
		TotalCount:     batch.TotalCount,
		CompletedCount: batch.CompletedCount,
		Status:         batch.Status,
		CreatedAt:      batch.CreatedAt,
		FinishedAt:     batch.FinishedAt,
	}
}
