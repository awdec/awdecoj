package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	sqldb "github.com/awdec/modern-oj/apps/api/internal/store/db"
)

// Postgres implements Store on top of a pgx connection pool and sqlc queries.
type Postgres struct {
	pool *pgxpool.Pool
	q    *sqldb.Queries
}

func NewPostgres(ctx context.Context, databaseURL string) (*Postgres, error) {
	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	poolConfig.MaxConns = 10
	poolConfig.MinConns = 1
	poolConfig.MaxConnLifetime = 30 * time.Minute
	poolConfig.MaxConnIdleTime = 5 * time.Minute
	poolConfig.HealthCheckPeriod = time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create database pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}

	return &Postgres{pool: pool, q: sqldb.New(pool)}, nil
}

func (p *Postgres) Close() {
	p.pool.Close()
}

func (p *Postgres) Ping(ctx context.Context) error {
	return p.pool.Ping(ctx)
}

func (p *Postgres) ListProblems(
	ctx context.Context,
	params ListProblemsParams,
) (ListProblemsResult, error) {
	query := params.Query
	difficulty := params.Difficulty
	tag := params.Tag

	total, err := p.q.CountProblems(ctx, sqldb.CountProblemsParams{
		Query:      query,
		Difficulty: difficulty,
		Tag:        tag,
	})
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("count problems: %w", err)
	}

	rows, err := p.q.ListProblems(ctx, sqldb.ListProblemsParams{
		Query:      query,
		Difficulty: difficulty,
		Tag:        tag,
		PageOffset: int32((params.Page - 1) * params.PageSize),
		PageSize:   int32(params.PageSize),
	})
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("list problems: %w", err)
	}

	tags, err := p.q.ListProblemTags(ctx)
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("list problem tags: %w", err)
	}

	countRows, err := p.q.CountProblemsByDifficulty(ctx)
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("count problems by difficulty: %w", err)
	}

	counts := map[string]int{"easy": 0, "medium": 0, "hard": 0}
	for _, row := range countRows {
		counts[row.Difficulty] = int(row.Count)
	}

	items := make([]ProblemSummary, 0, len(rows))
	for _, row := range rows {
		items = append(items, ProblemSummary{
			ID:            row.ID,
			Code:          row.Code,
			Slug:          row.Slug,
			Title:         row.Title,
			Difficulty:    row.Difficulty,
			Tags:          row.Tags,
			TimeLimitMs:   row.TimeLimitMs,
			MemoryLimitMb: row.MemoryLimitMb,
			SampleCount:   row.SampleCount,
		})
	}

	return ListProblemsResult{
		Items:            items,
		Total:            int(total),
		Tags:             tags,
		DifficultyCounts: counts,
	}, nil
}

func (p *Postgres) GetProblem(ctx context.Context, slug string) (ProblemDetail, error) {
	row, err := p.q.GetPublishedProblemBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return ProblemDetail{}, ErrNotFound
	}
	if err != nil {
		return ProblemDetail{}, fmt.Errorf("get problem by slug: %w", err)
	}

	sampleRows, err := p.q.ListSampleCases(ctx, row.ID)
	if err != nil {
		return ProblemDetail{}, fmt.Errorf("list sample cases: %w", err)
	}

	samples := make([]Sample, 0, len(sampleRows))
	for _, sample := range sampleRows {
		samples = append(samples, Sample{Input: sample.InputText, Output: sample.ExpectedOutputText})
	}

	return ProblemDetail{
		ProblemSummary: ProblemSummary{
			ID:            row.ID,
			Code:          row.Code,
			Slug:          row.Slug,
			Title:         row.Title,
			Difficulty:    row.Difficulty,
			Tags:          row.Tags,
			TimeLimitMs:   row.TimeLimitMs,
			MemoryLimitMb: row.MemoryLimitMb,
			SampleCount:   int32(len(samples)),
		},
		StatementMD: row.StatementMd,
		Samples:     samples,
	}, nil
}

func (p *Postgres) GetProblemByID(ctx context.Context, id int64) (ProblemSummary, error) {
	row, err := p.q.GetPublishedProblemByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ProblemSummary{}, ErrNotFound
	}
	if err != nil {
		return ProblemSummary{}, fmt.Errorf("get problem by id: %w", err)
	}

	return ProblemSummary{
		ID:    row.ID,
		Code:  row.Code,
		Slug:  row.Slug,
		Title: row.Title,
	}, nil
}

func (p *Postgres) CreateSubmission(
	ctx context.Context,
	params CreateSubmissionParams,
) (Submission, error) {
	row, err := p.q.CreateSubmission(ctx, sqldb.CreateSubmissionParams{
		ProblemID:        params.ProblemID,
		Language:         params.Language,
		SourceCode:       params.SourceCode,
		SessionTokenHash: params.SessionTokenHash,
	})
	if err != nil {
		return Submission{}, fmt.Errorf("create submission: %w", err)
	}

	return Submission{
		ID:         row.ID,
		ProblemID:  params.ProblemID,
		Language:   params.Language,
		SourceCode: params.SourceCode,
		Status:     row.Status,
		TotalCount: row.TotalCount,
		CreatedAt:  row.CreatedAt.Time,
	}, nil
}

func (p *Postgres) GetSubmission(
	ctx context.Context,
	id uuid.UUID,
	sessionTokenHash string,
) (Submission, error) {
	row, err := p.q.GetSubmissionForSession(ctx, sqldb.GetSubmissionForSessionParams{
		ID:               id,
		SessionTokenHash: sessionTokenHash,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Submission{}, ErrNotFound
	}
	if err != nil {
		return Submission{}, fmt.Errorf("get submission: %w", err)
	}

	submission := Submission{
		ID:           row.ID,
		ProblemID:    row.ProblemID,
		ProblemCode:  row.ProblemCode,
		ProblemSlug:  row.ProblemSlug,
		ProblemTitle: row.ProblemTitle,
		Language:     row.Language,
		SourceCode:   row.SourceCode,
		Status:       row.Status,
		Verdict:      row.Verdict,
		PassedCount:  row.PassedCount,
		TotalCount:   row.TotalCount,
		TimeMs:       row.TimeMs,
		MemoryKb:     row.MemoryKb,
		CompileLog:   row.CompileLog,
		CreatedAt:    row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		submission.FinishedAt = &finished
	}

	return submission, nil
}
