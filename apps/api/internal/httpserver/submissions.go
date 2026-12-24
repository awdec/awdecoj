package httpserver

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"mime"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

const (
	maxRequestBytes = 128 * 1024
	maxSourceBytes  = 64 * 1024
	languageCpp20   = "cpp20"
	languagePython3 = "python3"
	judgeModeICPC   = "icpc"
	judgeModeIOI    = "ioi"
)

func isSupportedJudgeMode(mode string) bool {
	return mode == judgeModeICPC || mode == judgeModeIOI
}

func isSupportedLanguage(language string) bool {
	return language == languageCpp20 || language == languagePython3
}

type createSubmissionRequest struct {
	ProblemID  int64  `json:"problemId"`
	Language   string `json:"language"`
	JudgeMode  string `json:"judgeMode"`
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

type submissionTestResultResponse struct {
	Ordinal  int32  `json:"ordinal"`
	IsSample bool   `json:"isSample"`
	Verdict  string `json:"verdict"`
	TimeMs   int32  `json:"timeMs"`
	MemoryKb int32  `json:"memoryKb"`
}

type submissionResponse struct {
	ID              uuid.UUID                      `json:"id"`
	Username        string                         `json:"username"`
	Problem         submissionProblem              `json:"problem"`
	Language        string                         `json:"language"`
	SourceCode      string                         `json:"sourceCode"`
	Status          string                         `json:"status"`
	Verdict         *string                        `json:"verdict"`
	JudgeMode       string                         `json:"judgeMode"`
	PassedCount     *int32                         `json:"passedCount"`
	Score           *float64                       `json:"score"`
	TotalCount      int32                          `json:"totalCount"`
	CurrentCase     int32                          `json:"currentCase"`
	TimeMs          *int32                         `json:"timeMs"`
	MemoryKb        *int32                         `json:"memoryKb"`
	CompileLog      *string                        `json:"compileLog"`
	JudgeEnvVersion *string                        `json:"judgeEnvVersion"`
	TestResults     []submissionTestResultResponse `json:"testResults"`
	CreatedAt       time.Time                      `json:"createdAt"`
	FinishedAt      *time.Time                     `json:"finishedAt"`
}

type submissionListItemResponse struct {
	ID          uuid.UUID         `json:"id"`
	Username    string            `json:"username"`
	Problem     submissionProblem `json:"problem"`
	Language    string            `json:"language"`
	Status      string            `json:"status"`
	Verdict     *string           `json:"verdict"`
	JudgeMode   string            `json:"judgeMode"`
	PassedCount *int32            `json:"passedCount"`
	Score       *float64          `json:"score"`
	TotalCount  int32             `json:"totalCount"`
	CurrentCase int32             `json:"currentCase"`
	TimeMs      *int32            `json:"timeMs"`
	MemoryKb    *int32            `json:"memoryKb"`
	CreatedAt   time.Time         `json:"createdAt"`
	FinishedAt  *time.Time        `json:"finishedAt"`
}

type listSubmissionsResponse struct {
	Items      []submissionListItemResponse `json:"items"`
	Page       int                          `json:"page"`
	PageSize   int                          `json:"pageSize"`
	Total      int                          `json:"total"`
	TotalPages int                          `json:"totalPages"`
}

var allowedVerdicts = map[string]struct{}{
	"AC": {}, "WA": {}, "TLE": {}, "MLE": {}, "RE": {}, "OLE": {}, "CE": {}, "SE": {},
}

func (s *Server) handleListSubmissions(w http.ResponseWriter, r *http.Request) {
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

	problemSlug := strings.TrimSpace(r.URL.Query().Get("problemSlug"))
	if len([]rune(problemSlug)) > 100 {
		writeError(w, http.StatusBadRequest, "invalid_problem_slug", "problemSlug is too long")
		return
	}

	problemQuery := strings.TrimSpace(r.URL.Query().Get("problemQuery"))
	if len([]rune(problemQuery)) > 100 {
		writeError(w, http.StatusBadRequest, "invalid_problem_query", "problemQuery is too long")
		return
	}

	username := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("username")))
	if len([]rune(username)) > 24 {
		writeError(w, http.StatusBadRequest, "invalid_username", "username is too long")
		return
	}

	verdict := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("verdict")))
	if verdict == "ALL" {
		verdict = ""
	}
	if verdict != "" {
		if _, ok := allowedVerdicts[verdict]; !ok {
			writeError(w, http.StatusBadRequest, "invalid_verdict", "unsupported verdict filter")
			return
		}
	}

	language := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("language")))
	if language == "all" {
		language = ""
	}
	if language != "" && !isSupportedLanguage(language) {
		writeError(w, http.StatusBadRequest, "invalid_language", "language must be cpp20 or python3")
		return
	}

	scope := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("scope")))
	if scope != "" && scope != "mine" && scope != "all" {
		writeError(w, http.StatusBadRequest, "invalid_scope", "scope must be mine or all")
		return
	}

	user, _ := UserFromContext(r.Context())
	if scope == "all" && !s.authService.IsAdmin(user) {
		writeError(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		return
	}

	w.Header().Set("Cache-Control", "no-store")

	var (
		result store.ListSubmissionsResult
	)
	if scope == "all" {
		result, err = s.store.ListAllSubmissions(r.Context(), store.ListSubmissionsParams{
			Username:     username,
			ProblemSlug:  problemSlug,
			ProblemQuery: problemQuery,
			Verdict:      verdict,
			Language:     language,
			Page:         page,
			PageSize:     pageSize,
		})
	} else {
		result, err = s.store.ListSubmissionsForUser(r.Context(), store.ListSubmissionsForUserParams{
			UserID:       user.ID,
			Username:     username,
			ProblemSlug:  problemSlug,
			ProblemQuery: problemQuery,
			Verdict:      verdict,
			Language:     language,
			Page:         page,
			PageSize:     pageSize,
		})
	}
	if err != nil {
		s.internalError(w, r, "list submissions", err)
		return
	}

	items := make([]submissionListItemResponse, 0, len(result.Items))
	for _, row := range result.Items {
		items = append(items, submissionListItemResponse{
			ID:       row.ID,
			Username: row.Username,
			Problem: submissionProblem{
				ID:    row.ProblemID,
				Code:  row.ProblemCode,
				Slug:  row.ProblemSlug,
				Title: row.ProblemTitle,
			},
			Language:    row.Language,
			Status:      row.Status,
			Verdict:     row.Verdict,
			JudgeMode:   row.JudgeMode,
			PassedCount: row.PassedCount,
			Score:       row.Score,
			TotalCount:  row.TotalCount,
			CurrentCase: row.CurrentCase,
			TimeMs:      row.TimeMs,
			MemoryKb:    row.MemoryKb,
			CreatedAt:   row.CreatedAt,
			FinishedAt:  row.FinishedAt,
		})
	}

	totalPages := 1
	if result.Total > 0 {
		totalPages = (result.Total + pageSize - 1) / pageSize
	}

	writeJSON(w, http.StatusOK, listSubmissionsResponse{
		Items:      items,
		Page:       page,
		PageSize:   pageSize,
		Total:      result.Total,
		TotalPages: totalPages,
	})
}

func (s *Server) handleCreateSubmission(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())

	if retry, limited := s.allowSubmission(r, user.ID.String()); limited {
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
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) {
			writeError(w, http.StatusRequestEntityTooLarge, "request_too_large", "request body is too large")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_json", "request body must contain a single JSON object")
		return
	}

	if request.ProblemID <= 0 {
		writeError(w, http.StatusBadRequest, "invalid_problem_id", "problemId must be positive")
		return
	}
	if !isSupportedLanguage(request.Language) {
		writeError(w, http.StatusBadRequest, "invalid_language", "language must be cpp20 or python3")
		return
	}
	if request.JudgeMode == "" {
		request.JudgeMode = judgeModeICPC
	}
	if !isSupportedJudgeMode(request.JudgeMode) {
		writeError(w, http.StatusBadRequest, "invalid_judge_mode", "judgeMode must be icpc or ioi")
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

	submission, err := s.store.CreateSubmissionForUser(r.Context(), store.CreateSubmissionForUserParams{
		ProblemID:   request.ProblemID,
		Language:    request.Language,
		JudgeMode:   request.JudgeMode,
		SourceCode:  request.SourceCode,
		UserID:      user.ID,
		MaxInFlight: s.submitMaxInFlight,
		DailyQuota:  s.dailyQuotaForUser(user),
	})
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	case errors.Is(err, store.ErrInFlightLimitExceeded):
		s.inFlightRejected.Add(1)
		w.Header().Set("Retry-After", "2")
		writeError(w, http.StatusTooManyRequests, "in_flight_limit", "too many in-flight submissions, please wait for judging to complete")
		return
	case errors.Is(err, store.ErrDailyQuotaExceeded):
		s.dailyQuotaRejected.Add(1)
		w.Header().Set("Retry-After", strconv.Itoa(secondsUntilNextUTCDay(s.now())))
		writeError(w, http.StatusTooManyRequests, "daily_quota_exceeded", "daily submission quota exceeded, resets at 00:00 UTC")
		return
	case err != nil:
		s.internalError(w, r, "create submission", err)
		return
	}
	s.submissionsCreated.Add(1)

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

	user, _ := UserFromContext(r.Context())
	submission, err := s.getSubmissionForActor(r.Context(), id, user)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "submission not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get submission", err)
		return
	}

	testResults := make([]submissionTestResultResponse, 0, len(submission.TestResults))
	passedCount := submission.PassedCount
	score := submission.Score
	// ICPC 只反馈答题状态，即便历史行存有逐点结果也不在详情接口返回。
	if submission.JudgeMode != judgeModeICPC {
		for _, item := range submission.TestResults {
			testResults = append(testResults, submissionTestResultResponse{
				Ordinal:  item.Ordinal,
				IsSample: item.IsSample,
				Verdict:  item.Verdict,
				TimeMs:   item.TimeMs,
				MemoryKb: item.MemoryKb,
			})
		}
	} else {
		passedCount = nil
		score = nil
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, submissionResponse{
		ID:       submission.ID,
		Username: submission.Username,
		Problem: submissionProblem{
			ID:    submission.ProblemID,
			Code:  submission.ProblemCode,
			Slug:  submission.ProblemSlug,
			Title: submission.ProblemTitle,
		},
		Language:        submission.Language,
		SourceCode:      submission.SourceCode,
		Status:          submission.Status,
		Verdict:         submission.Verdict,
		JudgeMode:       submission.JudgeMode,
		PassedCount:     passedCount,
		Score:           score,
		TotalCount:      submission.TotalCount,
		CurrentCase:     submission.CurrentCase,
		TimeMs:          submission.TimeMs,
		MemoryKb:        submission.MemoryKb,
		CompileLog:      submission.CompileLog,
		JudgeEnvVersion: submission.JudgeEnvVersion,
		TestResults:     testResults,
		CreatedAt:       submission.CreatedAt,
		FinishedAt:      submission.FinishedAt,
	})
}

func (s *Server) getSubmissionForActor(ctx context.Context, id uuid.UUID, user store.User) (store.Submission, error) {
	if s.authService.IsAdmin(user) {
		return s.store.GetSubmissionByID(ctx, id)
	}
	return s.store.GetSubmissionForUser(ctx, id, user.ID)
}

func (s *Server) dailyQuotaForUser(user store.User) int {
	if s.authService.HasRole(user, auth.RoleAdmin) {
		return s.submitDailyQuotaAdmin
	}
	if s.authService.HasRole(user, auth.RoleProblemSetter) {
		return s.submitDailyQuotaProblemSetter
	}
	return s.submitDailyQuota
}

func secondsUntilNextUTCDay(now time.Time) int {
	utc := now.UTC()
	nextMidnight := utc.Truncate(24 * time.Hour).Add(24 * time.Hour)
	seconds := int(math.Ceil(nextMidnight.Sub(utc).Seconds()))
	if seconds < 1 {
		return 1
	}
	return seconds
}

func (s *Server) allowSubmission(r *http.Request, sessionHash string) (time.Duration, bool) {
	if s.ipLimiter.Enabled() {
		if allowed, retry := s.ipLimiter.Allow(clientIP(r)); !allowed {
			return retry, true
		}
	}
	if s.sessionLimiter.Enabled() {
		if allowed, retry := s.sessionLimiter.Allow(sessionHash); !allowed {
			return retry, true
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
