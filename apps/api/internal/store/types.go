// Package store is the persistence boundary for the API.
package store

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

// ErrNotFound is returned when a requested row does not exist or is not visible.
var ErrNotFound = errors.New("store: not found")

type ProblemSummary struct {
	ID            int64
	Code          string
	Slug          string
	Title         string
	Difficulty    string
	Tags          []string
	TimeLimitMs   int32
	MemoryLimitMb int32
	SampleCount   int32
}

type Sample struct {
	Input  string
	Output string
}

type ProblemDetail struct {
	ProblemSummary
	StatementMD string
	Samples     []Sample
}

type ListProblemsParams struct {
	Query      string
	Difficulty string
	Tag        string
	Page       int
	PageSize   int
}

type ListProblemsResult struct {
	Items            []ProblemSummary
	Total            int
	Tags             []string
	DifficultyCounts map[string]int
}

type CreateSubmissionParams struct {
	ProblemID        int64
	Language         string
	SourceCode       string
	SessionTokenHash string
}

type Submission struct {
	ID           uuid.UUID
	ProblemID    int64
	ProblemCode  string
	ProblemSlug  string
	ProblemTitle string
	Language     string
	SourceCode   string
	Status       string
	Verdict      *string
	PassedCount  int32
	TotalCount   int32
	TimeMs       *int32
	MemoryKb     *int32
	CompileLog   *string
	CreatedAt    time.Time
	FinishedAt   *time.Time
}

// Store is the API-facing persistence interface. Handlers depend on this
// interface so their tests do not need a live PostgreSQL instance.
type Store interface {
	ListProblems(ctx context.Context, params ListProblemsParams) (ListProblemsResult, error)
	GetProblem(ctx context.Context, slug string) (ProblemDetail, error)
	GetProblemByID(ctx context.Context, id int64) (ProblemSummary, error)
	CreateSubmission(ctx context.Context, params CreateSubmissionParams) (Submission, error)
	GetSubmission(ctx context.Context, id uuid.UUID, sessionTokenHash string) (Submission, error)
	Ping(ctx context.Context) error
}
