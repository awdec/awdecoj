package httpserver

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

const (
	defaultPageSize = 20
	maxPageSize     = 50
)

type problemListItem struct {
	ID            int64    `json:"id"`
	Code          string   `json:"code"`
	Slug          string   `json:"slug"`
	Title         string   `json:"title"`
	Difficulty    string   `json:"difficulty"`
	Tags          []string `json:"tags"`
	TimeLimitMs   int32    `json:"timeLimitMs"`
	MemoryLimitMb int32    `json:"memoryLimitMb"`
	SampleCount   int32    `json:"sampleCount"`
	UserStatus    string   `json:"userStatus"`
}

type listProblemsResponse struct {
	Items            []problemListItem `json:"items"`
	Page             int               `json:"page"`
	PageSize         int               `json:"pageSize"`
	Total            int               `json:"total"`
	TotalPages       int               `json:"totalPages"`
	SolvedCount      int               `json:"solvedCount"`
	Tags             []string          `json:"tags"`
	AppliedTags      []string          `json:"appliedTags"`
	TagCounts        map[string]int    `json:"tagCounts"`
	DifficultyCounts map[string]int    `json:"difficultyCounts"`
}

type sampleResponse struct {
	Input  string `json:"input"`
	Output string `json:"output"`
}

type languageOptionResponse struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

var defaultSupportedLanguages = []languageOptionResponse{
	{ID: languageCpp20, Label: "C++20"},
	{ID: languagePython3, Label: "Python 3"},
}

type problemDetailResponse struct {
	ID                 int64                    `json:"id"`
	Code               string                   `json:"code"`
	Slug               string                   `json:"slug"`
	Title              string                   `json:"title"`
	Difficulty         string                   `json:"difficulty"`
	Tags               []string                 `json:"tags"`
	StatementMD        string                   `json:"statementMd"`
	TimeLimitMs        int32                    `json:"timeLimitMs"`
	MemoryLimitMb      int32                    `json:"memoryLimitMb"`
	SupportedLanguages []languageOptionResponse `json:"supportedLanguages"`
	Samples            []sampleResponse         `json:"samples"`
}

func (s *Server) handleListProblems(w http.ResponseWriter, r *http.Request) {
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

	difficulty := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("difficulty")))
	if difficulty == "all" {
		difficulty = ""
	}
	if difficulty != "" && difficulty != "easy" && difficulty != "medium" && difficulty != "hard" {
		writeError(w, http.StatusBadRequest, "invalid_difficulty", "difficulty must be easy, medium or hard")
		return
	}

	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if len([]rune(query)) > 200 {
		writeError(w, http.StatusBadRequest, "invalid_query", "query is too long")
		return
	}
	rawTags := r.URL.Query()["tag"]
	if len(rawTags) > 100 {
		writeError(w, http.StatusBadRequest, "invalid_tag", "too many tags")
		return
	}
	tags := make([]string, 0, len(rawTags))
	for _, raw := range rawTags {
		tag := strings.TrimSpace(raw)
		if len([]rune(tag)) > 100 {
			writeError(w, http.StatusBadRequest, "invalid_tag", "tag is too long")
			return
		}
		if tag != "" && !slices.Contains(tags, tag) {
			tags = append(tags, tag)
		}
	}

	user, _ := UserFromContext(r.Context())
	result, err := s.store.ListProblems(r.Context(), store.ListProblemsParams{
		Query:      query,
		Difficulty: difficulty,
		Tags:       tags,
		Page:       page,
		PageSize:   pageSize,
		UserID:     user.ID,
	})
	if err != nil {
		s.internalError(w, r, "list problems", err)
		return
	}

	items := make([]problemListItem, 0, len(result.Items))
	for _, item := range result.Items {
		userStatus := item.UserStatus
		if userStatus == "" {
			userStatus = store.UserStatusUntried
		}
		items = append(items, problemListItem{
			ID:            item.ID,
			Code:          item.Code,
			Slug:          item.Slug,
			Title:         item.Title,
			Difficulty:    item.Difficulty,
			Tags:          item.Tags,
			TimeLimitMs:   item.TimeLimitMs,
			MemoryLimitMb: item.MemoryLimitMb,
			SampleCount:   item.SampleCount,
			UserStatus:    userStatus,
		})
	}

	totalPages := 1
	if result.Total > 0 {
		totalPages = (result.Total + pageSize - 1) / pageSize
	}

	writeJSON(w, http.StatusOK, listProblemsResponse{
		Items:            items,
		Page:             page,
		PageSize:         pageSize,
		Total:            result.Total,
		TotalPages:       totalPages,
		SolvedCount:      result.SolvedCount,
		Tags:             result.Tags,
		AppliedTags:      tags,
		TagCounts:        result.TagCounts,
		DifficultyCounts: result.DifficultyCounts,
	})
}

func (s *Server) handleGetProblem(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	if slug == "" {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}

	problem, err := s.store.GetProblem(r.Context(), slug)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get problem", err)
		return
	}

	samples := make([]sampleResponse, 0, len(problem.Samples))
	for _, sample := range problem.Samples {
		samples = append(samples, sampleResponse{Input: sample.Input, Output: sample.Output})
	}

	writeJSON(w, http.StatusOK, problemDetailResponse{
		ID:                 problem.ID,
		Code:               problem.Code,
		Slug:               problem.Slug,
		Title:              problem.Title,
		Difficulty:         problem.Difficulty,
		Tags:               problem.Tags,
		StatementMD:        problem.StatementMD,
		TimeLimitMs:        problem.TimeLimitMs,
		MemoryLimitMb:      problem.MemoryLimitMb,
		SupportedLanguages: defaultSupportedLanguages,
		Samples:            samples,
	})
}

func (s *Server) handleReady(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{
			"status":   "unavailable",
			"database": "unconfigured",
		})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	if err := s.store.Ping(ctx); err != nil {
		s.logger.Warn("readiness check failed", "error", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{
			"status":   "unavailable",
			"database": "down",
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"status":   "ok",
		"database": "up",
	})
}

func intQuery(r *http.Request, key string, fallback, minValue, maxValue int) (int, error) {
	raw := r.URL.Query().Get(key)
	if raw == "" {
		return fallback, nil
	}

	value, err := strconv.Atoi(raw)
	if err != nil || value < minValue || value > maxValue {
		return 0, errors.New(key + " is out of range")
	}
	return value, nil
}
