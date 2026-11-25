package httpserver

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

const (
	maxRequestBytes = 128 * 1024
	maxSourceBytes  = 64 * 1024
	languageCpp20   = "cpp20"
)

type createSubmissionRequest struct {
	ProblemID  int64  `json:"problemId"`
	Language   string `json:"language"`
	SourceCode string `json:"sourceCode"`
}

type createSubmissionResponse struct {
	SubmissionID uuid.UUID `json:"submissionId"`
	Status       string    `json:"status"`
}

type submissionProblem struct {
	ID    int64  `json:"id"`
	Code  string `json:"code"`
	Slug  string `json:"slug"`
	Title string `json:"title"`
}

type submissionResponse struct {
	ID          uuid.UUID         `json:"id"`
	Problem     submissionProblem `json:"problem"`
	Language    string            `json:"language"`
	SourceCode  string            `json:"sourceCode"`
	Status      string            `json:"status"`
	Verdict     *string           `json:"verdict"`
	PassedCount int32             `json:"passedCount"`
	TotalCount  int32             `json:"totalCount"`
	TimeMs      *int32            `json:"timeMs"`
	MemoryKb    *int32            `json:"memoryKb"`
	CompileLog  *string           `json:"compileLog"`
	CreatedAt   time.Time         `json:"createdAt"`
	FinishedAt  *time.Time        `json:"finishedAt"`
}

func (s *Server) handleCreateSubmission(w http.ResponseWriter, r *http.Request) {
	if retry, limited := s.allowSubmission(r); limited {
		seconds := int(retry/time.Second) + 1
		if seconds < 1 {
			seconds = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(seconds))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many submissions, please retry later")
		return
	}

	if mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil ||
		mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	var request createSubmissionRequest
	if err := decoder.Decode(&request); err != nil {
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) {
			writeError(w, http.StatusRequestEntityTooLarge, "request_too_large", "request body is too large")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_json", "request body must be valid JSON")
		return
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		writeError(w, http.StatusBadRequest, "invalid_json", "request body must contain a single JSON object")
		return
	}

	if request.ProblemID <= 0 {
		writeError(w, http.StatusBadRequest, "invalid_problem_id", "problemId must be positive")
		return
	}
	if request.Language != languageCpp20 {
		writeError(w, http.StatusBadRequest, "invalid_language", "only cpp20 is supported")
		return
	}
	if strings.TrimSpace(request.SourceCode) == "" {
		writeError(w, http.StatusBadRequest, "empty_source", "sourceCode must not be empty")
		return
	}
	if len([]byte(request.SourceCode)) > maxSourceBytes {
		writeError(w, http.StatusBadRequest, "source_too_large", "sourceCode exceeds 64 KiB")
		return
	}

	if _, err := s.store.GetProblemByID(r.Context(), request.ProblemID); errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	} else if err != nil {
		s.internalError(w, r, "validate problem", err)
		return
	}

	sessionHash, err := s.sessions.Ensure(w, r)
	if err != nil {
		s.internalError(w, r, "ensure session", err)
		return
	}

	submission, err := s.store.CreateSubmission(r.Context(), store.CreateSubmissionParams{
		ProblemID:        request.ProblemID,
		Language:         request.Language,
		SourceCode:       request.SourceCode,
		SessionTokenHash: sessionHash,
	})
	if err != nil {
		s.internalError(w, r, "create submission", err)
		return
	}

	w.Header().Set("Location", "/api/v1/submissions/"+submission.ID.String())
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusAccepted, createSubmissionResponse{
		SubmissionID: submission.ID,
		Status:       submission.Status,
	})
}

func (s *Server) handleGetSubmission(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}

	sessionHash, ok := session.HashFromRequest(r)
	if !ok {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}

	submission, err := s.store.GetSubmission(r.Context(), id, sessionHash)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get submission", err)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, submissionResponse{
		ID: submission.ID,
		Problem: submissionProblem{
			ID:    submission.ProblemID,
			Code:  submission.ProblemCode,
			Slug:  submission.ProblemSlug,
			Title: submission.ProblemTitle,
		},
		Language:    submission.Language,
		SourceCode:  submission.SourceCode,
		Status:      submission.Status,
		Verdict:     submission.Verdict,
		PassedCount: submission.PassedCount,
		TotalCount:  submission.TotalCount,
		TimeMs:      submission.TimeMs,
		MemoryKb:    submission.MemoryKb,
		CompileLog:  submission.CompileLog,
		CreatedAt:   submission.CreatedAt,
		FinishedAt:  submission.FinishedAt,
	})
}

func (s *Server) allowSubmission(r *http.Request) (time.Duration, bool) {
	if s.ipLimiter.Enabled() {
		if allowed, retry := s.ipLimiter.Allow(clientIP(r)); !allowed {
			return retry, true
		}
	}
	if s.sessionLimiter.Enabled() {
		if hash, ok := session.HashFromRequest(r); ok {
			if allowed, retry := s.sessionLimiter.Allow(hash); !allowed {
				return retry, true
			}
		}
	}
	return 0, false
}

func clientIP(r *http.Request) string {
	address := r.RemoteAddr
	if host, _, err := net.SplitHostPort(address); err == nil {
		return host
	}
	if index := strings.Index(address, ","); index >= 0 {
		return strings.TrimSpace(address[:index])
	}
	if address == "" {
		return "unknown"
	}
	return address
}
