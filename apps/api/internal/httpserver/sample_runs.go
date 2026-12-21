package httpserver

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

const maxCustomInputBytes = 4 * 1024

type sampleRunRequest struct {
	Language    string  `json:"language"`
	SourceCode  string  `json:"sourceCode"`
	CustomInput *string `json:"customInput"`
}

type sampleRunCaseResponse struct {
	Ordinal        int32   `json:"ordinal"`
	Input          string  `json:"input"`
	ExpectedOutput *string `json:"expectedOutput"`
	ActualOutput   string  `json:"actualOutput"`
	Verdict        string  `json:"verdict"`
	TimeMs         int32   `json:"timeMs"`
	MemoryKb       int32   `json:"memoryKb"`
}

type sampleRunResponse struct {
	ID         uuid.UUID               `json:"id"`
	Language   string                  `json:"language"`
	Status     string                  `json:"status"`
	Verdict    *string                 `json:"verdict"`
	CompileLog *string                 `json:"compileLog"`
	Cases      []sampleRunCaseResponse `json:"cases"`
	CreatedAt  time.Time               `json:"createdAt"`
	FinishedAt *time.Time              `json:"finishedAt"`
}

func (s *Server) handleCreateSampleRun(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	if slug == "" {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}

	user, _ := UserFromContext(r.Context())

	if retry, limited := s.allowSampleRun(r, user.ID.String()); limited {
		seconds := int(retry/time.Second) + 1
		if seconds < 1 {
			seconds = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(seconds))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many sample runs, please retry later")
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

	var request sampleRunRequest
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

	if !isSupportedLanguage(request.Language) {
		writeError(w, http.StatusBadRequest, "invalid_language", "language must be cpp20 or python3")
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
	if request.CustomInput != nil && len([]byte(*request.CustomInput)) > maxCustomInputBytes {
		writeError(w, http.StatusBadRequest, "custom_input_too_large", "customInput exceeds 4 KiB")
		return
	}

	problem, err := s.store.GetProblem(r.Context(), slug)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "load problem for sample run", err)
		return
	}

	created, err := s.store.CreateSampleRunForUser(r.Context(), store.CreateSampleRunForUserParams{
		ProblemID:   problem.ID,
		Language:    request.Language,
		SourceCode:  request.SourceCode,
		CustomInput: request.CustomInput,
		UserID:      user.ID,
	})
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "create sample run", err)
		return
	}
	s.sampleRunsCreated.Add(1)

	current := created
	if s.sampleWaitTimeout > 0 {
		deadline := time.Now().Add(s.sampleWaitTimeout)
		ticker := time.NewTicker(80 * time.Millisecond)
		defer ticker.Stop()

		for time.Now().Before(deadline) {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				latest, pollErr := s.store.GetSampleRunForUser(r.Context(), created.ID, user.ID)
				if pollErr == nil {
					current = latest
					if current.Status == "FINISHED" {
						w.Header().Set("Cache-Control", "no-store")
						writeJSON(w, http.StatusOK, toSampleRunResponse(current))
						return
					}
				}
			}
		}
	}

	w.Header().Set("Location", "/api/v1/sample-runs/"+created.ID.String())
	w.Header().Set("Cache-Control", "no-store")
	statusCode := http.StatusAccepted
	if current.Status == "FINISHED" {
		statusCode = http.StatusOK
	}
	writeJSON(w, statusCode, toSampleRunResponse(current))
}

func (s *Server) handleGetSampleRun(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "sample run not found")
		return
	}

	user, _ := UserFromContext(r.Context())
	run, err := s.store.GetSampleRunForUser(r.Context(), id, user.ID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sample run not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get sample run", err)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toSampleRunResponse(run))
}

func toSampleRunResponse(run store.SampleRun) sampleRunResponse {
	cases := make([]sampleRunCaseResponse, 0, len(run.Cases))
	for _, c := range run.Cases {
		cases = append(cases, sampleRunCaseResponse{
			Ordinal:        c.Ordinal,
			Input:          c.Input,
			ExpectedOutput: c.ExpectedOutput,
			ActualOutput:   c.ActualOutput,
			Verdict:        c.Verdict,
			TimeMs:         c.TimeMs,
			MemoryKb:       c.MemoryKb,
		})
	}
	return sampleRunResponse{
		ID:         run.ID,
		Language:   run.Language,
		Status:     run.Status,
		Verdict:    run.Verdict,
		CompileLog: run.CompileLog,
		Cases:      cases,
		CreatedAt:  run.CreatedAt,
		FinishedAt: run.FinishedAt,
	}
}

func (s *Server) allowSampleRun(r *http.Request, sessionHash string) (time.Duration, bool) {
	if s.sampleIPLimiter.Enabled() {
		if allowed, retry := s.sampleIPLimiter.Allow(clientIP(r)); !allowed {
			return retry, true
		}
	}
	if s.sampleSessionLimiter.Enabled() {
		if allowed, retry := s.sampleSessionLimiter.Allow(sessionHash); !allowed {
			return retry, true
		}
	}
	return 0, false
}
