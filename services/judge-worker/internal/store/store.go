// Package store implements the Judge Worker's database access.
package store

import (
	"context"
	"encoding/json"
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
	ID                uuid.UUID
	ProblemID         int64
	Language          string
	JudgeMode         string
	SourceCode        string
	TotalCount        int32
	AttemptCount      int32
	AttemptSeq        int32
	QueuePriority     string
	RejudgeBatchID    *uuid.UUID
	ClaimToken        pgtype.UUID
	TimeLimitMs       int32
	MemoryLimitMb     int32
	TestSetID         uuid.UUID
	TestSetSHA256     string
	TestSetStorageKey string
	CheckerType       string
	CheckerConfig     []byte
}

type TestSet struct {
	ID            uuid.UUID
	ArchiveSHA256 string
	StorageKey    string
	CheckerType   string
	CheckerConfig []byte
}

type TestSetManifest struct {
	Ordinal      int32
	IsSample     bool
	InputSHA256  string
	OutputSHA256 string
}

type TestResult struct {
	Ordinal  int32  `json:"ordinal"`
	IsSample bool   `json:"isSample"`
	Verdict  string `json:"verdict"`
	TimeMs   int32  `json:"timeMs"`
	MemoryKb int32  `json:"memoryKb"`
}

type FinishParams struct {
	ID              uuid.UUID
	ClaimToken      pgtype.UUID
	Verdict         string
	PassedCount     *int32
	Score           *float64
	TotalCount      int32
	CurrentCase     int32
	TimeMs          *int32
	MemoryKb        *int32
	CompileLog      *string
	JudgeEnvVersion *string
	TestResults     []TestResult
}

type ClaimedSampleRun struct {
	ID            uuid.UUID
	ProblemID     int64
	Language      string
	SourceCode    string
	CustomInput   *string
	ClaimToken    pgtype.UUID
	TimeLimitMs   int32
	MemoryLimitMb int32
}

type FinishSampleRunParams struct {
	ID         uuid.UUID
	ClaimToken pgtype.UUID
	Verdict    string
	CompileLog *string
	Cases      any
}

type ClaimedSolutionVerification struct {
	ID                uuid.UUID
	ProblemID         int64
	TestSetID         uuid.UUID
	Language          string
	SourceCode        string
	TimeLimitMs       int32
	MemoryLimitMb     int32
	ClaimToken        pgtype.UUID
	TestSetSHA256     string
	TestSetStorageKey string
	CheckerType       string
	CheckerConfig     []byte
}

type FinishSolutionVerificationParams struct {
	ID              uuid.UUID
	ClaimToken      pgtype.UUID
	Verdict         string
	PassedCount     int32
	TotalCount      int32
	MaxTimeMs       *int32
	MaxMemoryKb     *int32
	CompileLog      *string
	JudgeEnvVersion *string
	Cases           any
}

type Store struct {
	pool     *pgxpool.Pool
	q        *sqldb.Queries
	workerID string
}

func (s *Store) SetWorkerID(workerID string) {
	s.workerID = workerID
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

// Claim atomically takes one PENDING submission, or an expired active one.
// Exhausted expired tasks are marked SE before the next candidate is selected.
func (s *Store) Claim(
	ctx context.Context,
	leaseSeconds int32,
	maxAttempts int32,
) (*ClaimedSubmission, error) {
	return s.claimSubmissionTx(ctx, maxAttempts, func(qtx *sqldb.Queries) (sqldb.ClaimSubmissionRow, error) {
		return qtx.ClaimSubmission(ctx, sqldb.ClaimSubmissionParams{
			LeaseSeconds: leaseSeconds,
			MaxAttempts:  maxAttempts,
		})
	})
}

// ClaimByID atomically claims a specific submission by ID (typically popped from a Redis Stream).
func (s *Store) ClaimByID(
	ctx context.Context,
	submissionID uuid.UUID,
	leaseSeconds int32,
	maxAttempts int32,
) (*ClaimedSubmission, error) {
	return s.claimSubmissionTx(ctx, maxAttempts, func(qtx *sqldb.Queries) (sqldb.ClaimSubmissionRow, error) {
		row, err := qtx.ClaimSubmissionByID(ctx, sqldb.ClaimSubmissionByIDParams{
			ID:           submissionID,
			LeaseSeconds: leaseSeconds,
			MaxAttempts:  maxAttempts,
		})
		return sqldb.ClaimSubmissionRow(row), err
	})
}

func (s *Store) claimSubmissionTx(
	ctx context.Context,
	maxAttempts int32,
	claimFn func(qtx *sqldb.Queries) (sqldb.ClaimSubmissionRow, error),
) (*ClaimedSubmission, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin claim transaction: %w", err)
	}
	defer func() {
		_ = tx.Rollback(context.Background())
	}()

	qtx := s.q.WithTx(tx)

	// Attempts abandoned by an exhausted or superseded lease are real system-side failures.
	systemErrorVerdict := "SE"
	exhaustedRows, err := qtx.MarkExhaustedSubmissions(ctx, maxAttempts)
	if err != nil {
		return nil, fmt.Errorf("mark exhausted submissions: %w", err)
	}
	for _, ex := range exhaustedRows {
		if err := qtx.CloseOpenJudgeAttempts(ctx, sqldb.CloseOpenJudgeAttemptsParams{
			SubmissionID: ex.ID,
			Verdict:      &systemErrorVerdict,
		}); err != nil {
			return nil, fmt.Errorf("close exhausted judge attempt: %w", err)
		}
		if ex.RejudgeBatchID.Valid {
			if err := qtx.RefreshRejudgeBatchProgress(ctx, uuid.UUID(ex.RejudgeBatchID.Bytes)); err != nil {
				return nil, fmt.Errorf("refresh exhausted rejudge batch: %w", err)
			}
		}
	}

	row, err := claimFn(qtx)
	if errors.Is(err, pgx.ErrNoRows) {
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("commit empty claim: %w", err)
		}
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("claim submission: %w", err)
	}

	triggerReason := "INITIAL"
	if row.WasRecovery {
		if err := qtx.CloseOpenJudgeAttempts(ctx, sqldb.CloseOpenJudgeAttemptsParams{
			SubmissionID: row.ID,
			Verdict:      &systemErrorVerdict,
		}); err != nil {
			return nil, fmt.Errorf("close previous expired attempt: %w", err)
		}
		triggerReason = "LEASE_RECOVERY"
	} else if row.JudgeAttemptSeq > 1 {
		triggerReason = "ADMIN_REJUDGE"
	}

	if err := qtx.InsertJudgeAttempt(ctx, sqldb.InsertJudgeAttemptParams{
		SubmissionID:   row.ID,
		AttemptNo:      row.JudgeAttemptSeq,
		TriggerReason:  triggerReason,
		RejudgeBatchID: row.RejudgeBatchID,
		TestsetID:      pgtype.UUID{Bytes: row.TestsetID, Valid: true},
		WorkerID:       s.workerID,
		CheckerType:    row.CheckerType,
		CheckerConfig:  row.CheckerConfig,
	}); err != nil {
		return nil, fmt.Errorf("insert judge attempt: %w", err)
	}

	if row.RejudgeBatchID.Valid {
		if err := qtx.RefreshRejudgeBatchProgress(ctx, uuid.UUID(row.RejudgeBatchID.Bytes)); err != nil {
			return nil, fmt.Errorf("refresh claimed rejudge batch: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit claim: %w", err)
	}

	var batchIDPtr *uuid.UUID
	if row.RejudgeBatchID.Valid {
		bid := uuid.UUID(row.RejudgeBatchID.Bytes)
		batchIDPtr = &bid
	}

	return &ClaimedSubmission{
		ID:                row.ID,
		ProblemID:         row.ProblemID,
		Language:          row.Language,
		JudgeMode:         row.JudgeMode,
		SourceCode:        row.SourceCode,
		TotalCount:        row.TotalCount,
		AttemptCount:      row.AttemptCount,
		AttemptSeq:        row.JudgeAttemptSeq,
		QueuePriority:     row.QueuePriority,
		RejudgeBatchID:    batchIDPtr,
		ClaimToken:        row.ClaimToken,
		TimeLimitMs:       row.TimeLimitMs,
		MemoryLimitMb:     row.MemoryLimitMb,
		TestSetID:         row.TestsetID,
		TestSetSHA256:     row.ArchiveSha256,
		TestSetStorageKey: row.StorageKey,
		CheckerType:       row.CheckerType,
		CheckerConfig:     row.CheckerConfig,
	}, nil
}

func (s *Store) TestSetManifests(ctx context.Context, testSetID uuid.UUID) ([]TestSetManifest, error) {
	rows, err := s.q.ListTestSetManifestsForArchive(ctx, testSetID)
	if err != nil {
		return nil, fmt.Errorf("list test-set manifests: %w", err)
	}
	manifests := make([]TestSetManifest, 0, len(rows))
	for _, row := range rows {
		manifests = append(manifests, TestSetManifest{
			Ordinal: row.Ordinal, IsSample: row.IsSample,
			InputSHA256: row.InputSha256, OutputSHA256: row.OutputSha256,
		})
	}
	return manifests, nil
}

func (s *Store) ActiveTestSet(ctx context.Context, problemID int64) (TestSet, error) {
	row, err := s.q.GetActiveTestSetForJudge(ctx, problemID)
	if err != nil {
		return TestSet{}, fmt.Errorf("get active test set: %w", err)
	}
	return TestSet{
		ID:            row.ID,
		ArchiveSHA256: row.ArchiveSha256,
		StorageKey:    row.StorageKey,
		CheckerType:   row.CheckerType,
		CheckerConfig: row.CheckerConfig,
	}, nil
}

func (s *Store) UpdateStage(
	ctx context.Context,
	id uuid.UUID,
	claimToken pgtype.UUID,
	status string,
	currentCase int32,
) (bool, error) {
	affected, err := s.q.UpdateSubmissionStage(ctx, sqldb.UpdateSubmissionStageParams{
		Status:      status,
		CurrentCase: currentCase,
		ID:          id,
		ClaimToken:  claimToken,
	})
	if err != nil {
		return false, fmt.Errorf("update submission stage: %w", err)
	}
	return affected == 1, nil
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

// Finish atomically writes the final submission verdict and sanitized per-case
// summaries inside a single transaction guarded by claim_token.
func (s *Store) Finish(ctx context.Context, params FinishParams) (bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, fmt.Errorf("begin finish transaction: %w", err)
	}
	defer func() {
		_ = tx.Rollback(context.Background())
	}()

	qtx := s.q.WithTx(tx)
	currentCase := params.CurrentCase
	if currentCase <= 0 {
		currentCase = params.TotalCount
	}

	affected, err := qtx.FinishSubmission(ctx, sqldb.FinishSubmissionParams{
		ID:              params.ID,
		ClaimToken:      params.ClaimToken,
		Verdict:         &params.Verdict,
		PassedCount:     params.PassedCount,
		Score:           params.Score,
		TotalCount:      params.TotalCount,
		CurrentCase:     currentCase,
		TimeMs:          params.TimeMs,
		MemoryKb:        params.MemoryKb,
		CompileLog:      params.CompileLog,
		JudgeEnvVersion: params.JudgeEnvVersion,
	})
	if err != nil {
		return false, fmt.Errorf("finish submission: %w", err)
	}
	if affected != 1 {
		return false, nil
	}

	if err := qtx.DeleteSubmissionTestResults(ctx, params.ID); err != nil {
		return false, fmt.Errorf("clear prior test results: %w", err)
	}
	for _, item := range params.TestResults {
		if err := qtx.InsertSubmissionTestResult(ctx, sqldb.InsertSubmissionTestResultParams{
			SubmissionID: params.ID,
			Ordinal:      item.Ordinal,
			IsSample:     item.IsSample,
			Verdict:      item.Verdict,
			TimeMs:       item.TimeMs,
			MemoryKb:     item.MemoryKb,
		}); err != nil {
			return false, fmt.Errorf("insert test result %d: %w", item.Ordinal, err)
		}
	}

	results := params.TestResults
	if results == nil {
		results = []TestResult{}
	}
	encodedResults, err := json.Marshal(results)
	if err != nil {
		return false, fmt.Errorf("marshal attempt results: %w", err)
	}
	if err := qtx.FinishJudgeAttempt(ctx, sqldb.FinishJudgeAttemptParams{
		SubmissionID:    params.ID,
		Verdict:         &params.Verdict,
		PassedCount:     params.PassedCount,
		TotalCount:      params.TotalCount,
		TimeMs:          params.TimeMs,
		MemoryKb:        params.MemoryKb,
		CompileLog:      params.CompileLog,
		JudgeEnvVersion: params.JudgeEnvVersion,
		ResultsJson:     encodedResults,
	}); err != nil {
		return false, fmt.Errorf("finish judge attempt: %w", err)
	}

	batchID, batchErr := qtx.GetSubmissionBatchID(ctx, params.ID)
	if batchErr != nil && !errors.Is(batchErr, pgx.ErrNoRows) {
		return false, fmt.Errorf("get submission batch id: %w", batchErr)
	}
	if batchErr == nil && batchID.Valid {
		if err := qtx.RefreshRejudgeBatchProgress(ctx, uuid.UUID(batchID.Bytes)); err != nil {
			return false, fmt.Errorf("refresh rejudge batch on finish: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return false, fmt.Errorf("commit finish transaction: %w", err)
	}
	return true, nil
}

// CountByStatus returns submission counts grouped by status for metrics.
func (s *Store) CountByStatus(ctx context.Context) (map[string]int64, error) {
	rows, err := s.q.CountSubmissionsByStatus(ctx)
	if err != nil {
		return nil, fmt.Errorf("count submissions by status: %w", err)
	}
	counts := make(map[string]int64, len(rows))
	for _, row := range rows {
		counts[row.Status] = row.Count
	}
	return counts, nil
}

// ClaimSampleRun claims one pending or expired public-sample run task.
func (s *Store) ClaimSampleRun(ctx context.Context, leaseSeconds int32) (*ClaimedSampleRun, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin sample claim tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(context.Background())
	}()

	qtx := s.q.WithTx(tx)
	if err := qtx.DeleteExpiredSampleRuns(ctx); err != nil {
		return nil, fmt.Errorf("delete expired sample runs: %w", err)
	}

	row, err := qtx.ClaimSampleRun(ctx, leaseSeconds)
	if errors.Is(err, pgx.ErrNoRows) {
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("commit empty sample claim: %w", err)
		}
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("claim sample run: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit sample claim: %w", err)
	}

	return &ClaimedSampleRun{
		ID:            row.ID,
		ProblemID:     row.ProblemID,
		Language:      row.Language,
		SourceCode:    row.SourceCode,
		CustomInput:   row.CustomInput,
		ClaimToken:    row.ClaimToken,
		TimeLimitMs:   row.TimeLimitMs,
		MemoryLimitMb: row.MemoryLimitMb,
	}, nil
}

// FinishSampleRun writes the sample run outcome guarded by claim_token.
func (s *Store) FinishSampleRun(ctx context.Context, params FinishSampleRunParams) (bool, error) {
	encoded, err := json.Marshal(params.Cases)
	if err != nil {
		return false, fmt.Errorf("marshal sample results: %w", err)
	}
	affected, err := s.q.FinishSampleRun(ctx, sqldb.FinishSampleRunParams{
		ID:          params.ID,
		ClaimToken:  params.ClaimToken,
		Verdict:     &params.Verdict,
		CompileLog:  params.CompileLog,
		ResultsJson: encoded,
	})
	if err != nil {
		return false, fmt.Errorf("finish sample run: %w", err)
	}
	return affected == 1, nil
}

// ClaimSolutionVerification atomically claims one pending or expired admin
// solution verification task.
func (s *Store) ClaimSolutionVerification(ctx context.Context, leaseSeconds int32) (*ClaimedSolutionVerification, error) {
	row, err := s.q.ClaimSolutionVerification(ctx, leaseSeconds)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("claim solution verification: %w", err)
	}
	return &ClaimedSolutionVerification{
		ID:                row.ID,
		ProblemID:         row.ProblemID,
		TestSetID:         row.TestsetID,
		Language:          row.Language,
		SourceCode:        row.SourceCode,
		TimeLimitMs:       row.TimeLimitMs,
		MemoryLimitMb:     row.MemoryLimitMb,
		ClaimToken:        row.ClaimToken,
		TestSetSHA256:     row.ArchiveSha256,
		TestSetStorageKey: row.StorageKey,
		CheckerType:       row.CheckerType,
		CheckerConfig:     row.CheckerConfig,
	}, nil
}

func (s *Store) ExtendSolutionVerificationLease(
	ctx context.Context,
	id uuid.UUID,
	claimToken pgtype.UUID,
	leaseSeconds int32,
) (bool, error) {
	affected, err := s.q.ExtendSolutionVerificationLease(ctx, sqldb.ExtendSolutionVerificationLeaseParams{
		ID:           id,
		ClaimToken:   claimToken,
		LeaseSeconds: leaseSeconds,
	})
	if err != nil {
		return false, fmt.Errorf("extend solution verification lease: %w", err)
	}
	return affected == 1, nil
}

func (s *Store) FinishSolutionVerification(ctx context.Context, params FinishSolutionVerificationParams) (bool, error) {
	encoded, err := json.Marshal(params.Cases)
	if err != nil {
		return false, fmt.Errorf("marshal verification cases: %w", err)
	}
	affected, err := s.q.FinishSolutionVerification(ctx, sqldb.FinishSolutionVerificationParams{
		ID:              params.ID,
		ClaimToken:      params.ClaimToken,
		Verdict:         &params.Verdict,
		PassedCount:     params.PassedCount,
		TotalCount:      params.TotalCount,
		MaxTimeMs:       params.MaxTimeMs,
		MaxMemoryKb:     params.MaxMemoryKb,
		CompileLog:      params.CompileLog,
		JudgeEnvVersion: params.JudgeEnvVersion,
		ResultsJson:     encoded,
	})
	if err != nil {
		return false, fmt.Errorf("finish solution verification: %w", err)
	}
	return affected == 1, nil
}
