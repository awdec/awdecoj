// Package store implements the Judge Worker's database access.
package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

type ClaimedSubmission struct {
	ID            uuid.UUID
	ProblemID     int64
	Language      string
	SourceCode    string
	AttemptCount  int32
	ClaimToken    pgtype.UUID
	TimeLimitMs   int32
	MemoryLimitMb int32
}

type TestCase struct {
	Ordinal int32
	Input   string
	Output  string
}

type FinishParams struct {
	ID          uuid.UUID
	ClaimToken  pgtype.UUID
	Verdict     string
	PassedCount int32
	TotalCount  int32
	TimeMs      *int32
	MemoryKb    *int32
	CompileLog  *string
}

type Store struct {
	pool *pgxpool.Pool
	q    *sqldb.Queries
}

func New(ctx context.Context, databaseURL string) (*Store, error) {
	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	poolConfig.MaxConns = 4
	poolConfig.MinConns = 1
	poolConfig.MaxConnLifetime = 30 * time.Minute
	poolConfig.MaxConnIdleTime = 5 * time.Minute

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

	return &Store{pool: pool, q: sqldb.New(pool)}, nil
}

func (s *Store) Close() {
	s.pool.Close()
}

func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

// Claim atomically takes one PENDING submission, or an expired JUDGING one.
// Exhausted expired tasks are marked SE before the next candidate is selected.
func (s *Store) Claim(
	ctx context.Context,
	leaseSeconds int32,
	maxAttempts int32,
) (*ClaimedSubmission, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin claim transaction: %w", err)
	}
	defer func() {
		_ = tx.Rollback(context.Background())
	}()

	qtx := s.q.WithTx(tx)

	if _, err := qtx.MarkExhaustedSubmissions(ctx, maxAttempts); err != nil {
		return nil, fmt.Errorf("mark exhausted submissions: %w", err)
	}

	row, err := qtx.ClaimSubmission(ctx, sqldb.ClaimSubmissionParams{
		LeaseSeconds: leaseSeconds,
		MaxAttempts:  maxAttempts,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("commit empty claim: %w", err)
		}
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("claim submission: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit claim: %w", err)
	}

	return &ClaimedSubmission{
		ID:            row.ID,
		ProblemID:     row.ProblemID,
		Language:      row.Language,
		SourceCode:    row.SourceCode,
		AttemptCount:  row.AttemptCount,
		ClaimToken:    row.ClaimToken,
		TimeLimitMs:   row.TimeLimitMs,
		MemoryLimitMb: row.MemoryLimitMb,
	}, nil
}

func (s *Store) TestCases(ctx context.Context, problemID int64) ([]TestCase, error) {
	rows, err := s.q.ListTestCasesForJudge(ctx, problemID)
	if err != nil {
		return nil, fmt.Errorf("list test cases: %w", err)
	}

	cases := make([]TestCase, 0, len(rows))
	for _, row := range rows {
		cases = append(cases, TestCase{
			Ordinal: row.Ordinal,
			Input:   row.InputText,
			Output:  row.ExpectedOutputText,
		})
	}
	return cases, nil
}

func (s *Store) ExtendLease(
	ctx context.Context,
	id uuid.UUID,
	claimToken pgtype.UUID,
	leaseSeconds int32,
) (bool, error) {
	affected, err := s.q.ExtendSubmissionLease(ctx, sqldb.ExtendSubmissionLeaseParams{
		ID:           id,
		ClaimToken:   claimToken,
		LeaseSeconds: leaseSeconds,
	})
	if err != nil {
		return false, fmt.Errorf("extend submission lease: %w", err)
	}
	return affected == 1, nil
}

func (s *Store) Finish(ctx context.Context, params FinishParams) (bool, error) {
	affected, err := s.q.FinishSubmission(ctx, sqldb.FinishSubmissionParams{
		ID:          params.ID,
		ClaimToken:  params.ClaimToken,
		Verdict:     &params.Verdict,
		PassedCount: params.PassedCount,
		TotalCount:  params.TotalCount,
		TimeMs:      params.TimeMs,
		MemoryKb:    params.MemoryKb,
		CompileLog:  params.CompileLog,
	})
	if err != nil {
		return false, fmt.Errorf("finish submission: %w", err)
	}
	return affected == 1, nil
}
