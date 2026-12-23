package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

const (
	CheckerTypeStandard = "standard"
	CheckerTypeFloatEps = "float_eps"
	defaultFloatEps     = 1e-6
	maxFloatEps         = 1.0
)

var ErrInvalidChecker = errors.New("store: invalid checker configuration")

// NormalizeTestSetChecker validates and normalizes checkerType and checkerConfig into JSON bytes.
func NormalizeTestSetChecker(checkerType string, cfg *CheckerConfig) (string, []byte, CheckerConfig, error) {
	trimmed := strings.TrimSpace(checkerType)
	if trimmed == "" || trimmed == CheckerTypeStandard {
		raw, _ := json.Marshal(CheckerConfig{})
		return CheckerTypeStandard, raw, CheckerConfig{}, nil
	}
	if trimmed != CheckerTypeFloatEps {
		return "", nil, CheckerConfig{}, fmt.Errorf("%w: unsupported checkerType %q", ErrInvalidChecker, checkerType)
	}

	normalized := CheckerConfig{
		AbsEps: defaultFloatEps,
		RelEps: defaultFloatEps,
	}
	if cfg != nil {
		normalized = *cfg
	}
	if err := validateEpsValue("absEps", normalized.AbsEps); err != nil {
		return "", nil, CheckerConfig{}, err
	}
	if err := validateEpsValue("relEps", normalized.RelEps); err != nil {
		return "", nil, CheckerConfig{}, err
	}
	if normalized.AbsEps == 0 && normalized.RelEps == 0 {
		return "", nil, CheckerConfig{}, fmt.Errorf("%w: absEps and relEps cannot both be 0", ErrInvalidChecker)
	}

	raw, err := json.Marshal(normalized)
	if err != nil {
		return "", nil, CheckerConfig{}, fmt.Errorf("marshal checkerConfig: %w", err)
	}
	return CheckerTypeFloatEps, raw, normalized, nil
}

func validateEpsValue(name string, v float64) error {
	if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > maxFloatEps {
		return fmt.Errorf("%w: %s must be finite in [0, 1]", ErrInvalidChecker, name)
	}
	return nil
}

func decodeCheckerConfig(checkerType string, raw []byte) CheckerConfig {
	if checkerType != CheckerTypeFloatEps {
		return CheckerConfig{}
	}
	cfg := CheckerConfig{AbsEps: defaultFloatEps, RelEps: defaultFloatEps}
	if len(raw) > 0 && string(raw) != "{}" && string(raw) != "null" {
		_ = json.Unmarshal(raw, &cfg)
	}
	return cfg
}

// PublishOutboxEvents locks up to limit unpublished events with FOR UPDATE SKIP LOCKED, hands each
// one to publish while the row lock is still held, and marks the delivered ones published in the same
// transaction. Concurrent relays therefore never hand the same event to Redis twice, and a failed
// publish leaves its rows unpublished for the next tick.
func (p *Postgres) PublishOutboxEvents(
	ctx context.Context,
	limit int32,
	publish func(context.Context, OutboxEvent) error,
) (int, error) {
	published := 0
	var publishErr error
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		rows, err := q.ClaimOutboxBatch(ctx, limit)
		if err != nil {
			return fmt.Errorf("claim outbox batch: %w", err)
		}
		publishedIDs := make([]int64, 0, len(rows))
		for _, row := range rows {
			event := OutboxEvent{
				ID:        row.ID,
				Topic:     row.Topic,
				Payload:   row.Payload,
				CreatedAt: row.CreatedAt.Time,
			}
			if err := publish(ctx, event); err != nil {
				// Stop at the first failure but commit the events delivered so far; returning the error
				// here would roll back their marks and re-publish them on the next tick.
				publishErr = fmt.Errorf("xadd outbox event %d (%s): %w", row.ID, row.Topic, err)
				break
			}
			publishedIDs = append(publishedIDs, row.ID)
		}
		if len(publishedIDs) > 0 {
			if err := q.MarkOutboxPublished(ctx, publishedIDs); err != nil {
				return fmt.Errorf("mark outbox published: %w", err)
			}
		}
		published = len(publishedIDs)
		return nil
	})
	if err != nil {
		return 0, err
	}
	return published, publishErr
}

// PurgePublishedOutbox deletes already-published events older than olderThan so the table stays bounded.
func (p *Postgres) PurgePublishedOutbox(ctx context.Context, olderThan time.Duration) (int64, error) {
	deleted, err := p.q.DeletePublishedOutboxBefore(ctx, int32(olderThan.Seconds()))
	if err != nil {
		return 0, fmt.Errorf("purge published outbox events: %w", err)
	}
	return deleted, nil
}

func (p *Postgres) RejudgeSubmission(ctx context.Context, submissionID uuid.UUID) (RejudgeSubmissionResult, error) {
	var res RejudgeSubmissionResult
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		locked, err := q.LockSubmissionForAdmin(ctx, submissionID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock submission for rejudge: %w", err)
		}

		// Disallow disrupting a live worker whose lease is still active.
		if locked.Status == "COMPILING" || locked.Status == "RUNNING" || locked.Status == "JUDGING" {
			return fmt.Errorf("%w: submission is currently being judged", ErrConflict)
		}
		if !locked.ActiveTestsetID.Valid || locked.ActiveTestsetCaseCount == nil || *locked.ActiveTestsetCaseCount <= 0 {
			return ErrMissingActiveTestSet
		}

		seq := locked.JudgeAttemptSeq
		if locked.Status == "FINISHED" && seq == 0 {
			if err := snapshotInitialAttemptTx(ctx, q, locked.ID, locked.TestsetID, locked.Verdict, locked.PassedCount, locked.TotalCount, locked.TimeMs, locked.MemoryKb, locked.CompileLog, locked.JudgeEnvVersion, locked.CreatedAt, locked.FinishedAt); err != nil {
				return err
			}
			seq = 1
		}
		// An open attempt on a non-running submission was abandoned mid-flight (e.g. by a crash), which
		// is a system-side failure; the new run gets its own attempt row.
		systemErrorVerdict := "SE"
		if err := q.CloseOpenJudgeAttempts(ctx, sqldb.CloseOpenJudgeAttemptsParams{
			SubmissionID: locked.ID,
			Verdict:      &systemErrorVerdict,
		}); err != nil {
			return fmt.Errorf("close open attempts on rejudge: %w", err)
		}

		var prevBatch pgtype.UUID
		if locked.RejudgeBatchID.Valid {
			prevBatch = locked.RejudgeBatchID
		}

		updated, err := q.ResetSubmissionForRejudge(ctx, sqldb.ResetSubmissionForRejudgeParams{
			ID:               locked.ID,
			TotalCount:       *locked.ActiveTestsetCaseCount,
			ProblemVersionID: locked.ActiveVersionID,
			TestsetID:        locked.ActiveTestsetID,
			RejudgeBatchID:   pgtype.UUID{},
			JudgeAttemptSeq:  seq,
		})
		if err != nil {
			return fmt.Errorf("reset submission for rejudge: %w", err)
		}

		if prevBatch.Valid {
			// The submission is about to be rejudged outside this batch: stop counting it, otherwise a
			// FINISHED batch would drop below total_count and a pending one could never complete.
			if _, err := q.DetachSubmissionFromRejudgeBatch(ctx, uuid.UUID(prevBatch.Bytes)); err != nil {
				return fmt.Errorf("detach submission from prior rejudge batch: %w", err)
			}
			if err := q.RefreshRejudgeBatchProgress(ctx, uuid.UUID(prevBatch.Bytes)); err != nil {
				return fmt.Errorf("refresh prior rejudge batch: %w", err)
			}
		}

		if err := p.enqueueJudgeTx(ctx, q, updated.ID, "rejudge"); err != nil {
			return err
		}

		res = RejudgeSubmissionResult{
			SubmissionID:  updated.ID,
			Status:        updated.Status,
			QueuePriority: updated.QueuePriority,
			AttemptSeq:    updated.JudgeAttemptSeq,
		}
		return nil
	})
	if err != nil {
		return RejudgeSubmissionResult{}, err
	}
	p.notifyOutbox()
	return res, nil
}

func (p *Postgres) CancelSubmission(ctx context.Context, submissionID uuid.UUID) (CancelSubmissionResult, error) {
	var res CancelSubmissionResult
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		if _, err := q.LockSubmissionForAdmin(ctx, submissionID); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return fmt.Errorf("lock submission for cancel: %w", err)
		}

		cancelled, err := q.CancelSubmissionByID(ctx, submissionID)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: submission is already in a terminal state", ErrConflict)
		}
		if err != nil {
			return fmt.Errorf("cancel submission: %w", err)
		}

		// An admin cancellation is not a system error: close the interrupted attempt without a verdict
		// so the history does not show a fabricated SE.
		if err := q.CloseOpenJudgeAttempts(ctx, sqldb.CloseOpenJudgeAttemptsParams{SubmissionID: submissionID}); err != nil {
			return fmt.Errorf("close open judge attempts: %w", err)
		}
		if cancelled.RejudgeBatchID.Valid {
			if err := q.RefreshRejudgeBatchProgress(ctx, uuid.UUID(cancelled.RejudgeBatchID.Bytes)); err != nil {
				return fmt.Errorf("refresh rejudge batch on cancel: %w", err)
			}
		}

		res = CancelSubmissionResult{
			ID:     cancelled.ID,
			Status: cancelled.Status,
		}
		return nil
	})
	return res, err
}

func (p *Postgres) ListSubmissionAttempts(ctx context.Context, submissionID uuid.UUID) ([]JudgeAttempt, error) {
	if _, err := p.q.GetSubmissionByID(ctx, submissionID); errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, fmt.Errorf("check submission for attempts: %w", err)
	}

	rows, err := p.q.ListSubmissionJudgeAttempts(ctx, submissionID)
	if err != nil {
		return nil, fmt.Errorf("list submission judge attempts: %w", err)
	}
	attempts := make([]JudgeAttempt, 0, len(rows))
	for _, row := range rows {
		results := []SubmissionTestResult{}
		if len(row.ResultsJson) > 0 {
			if err := json.Unmarshal(row.ResultsJson, &results); err != nil {
				return nil, fmt.Errorf("decode attempt results: %w", err)
			}
		}
		item := JudgeAttempt{
			ID:              row.ID,
			SubmissionID:    row.SubmissionID,
			AttemptNo:       row.AttemptNo,
			TriggerReason:   row.TriggerReason,
			RejudgeBatchID:  pgtypeToUUIDPtr(row.RejudgeBatchID),
			TestSetID:       pgtypeToUUIDPtr(row.TestsetID),
			WorkerID:        row.WorkerID,
			Verdict:         row.Verdict,
			PassedCount:     row.PassedCount,
			TotalCount:      row.TotalCount,
			TimeMs:          row.TimeMs,
			MemoryKb:        row.MemoryKb,
			CompileLog:      row.CompileLog,
			JudgeEnvVersion: row.JudgeEnvVersion,
			CheckerType:     row.CheckerType,
			CheckerConfig:   decodeCheckerConfig(row.CheckerType, row.CheckerConfig),
			TestResults:     results,
			StartedAt:       row.StartedAt.Time,
		}
		if row.FinishedAt.Valid {
			finished := row.FinishedAt.Time
			item.FinishedAt = &finished
		}
		attempts = append(attempts, item)
	}
	return attempts, nil
}

func (p *Postgres) RejudgeProblem(ctx context.Context, problemID int64, actorID uuid.UUID) (RejudgeBatch, error) {
	var batchID uuid.UUID
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		prob, err := q.LockAdminProblem(ctx, problemID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock problem for rejudge: %w", err)
		}
		if !prob.ActiveTestsetID.Valid {
			return ErrMissingActiveTestSet
		}
		activeTS, err := q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
			ID:        uuid.UUID(prob.ActiveTestsetID.Bytes),
			ProblemID: problemID,
		})
		if errors.Is(err, pgx.ErrNoRows) || activeTS.Status != "READY" || activeTS.CaseCount <= 0 {
			return ErrMissingActiveTestSet
		}
		if err != nil {
			return fmt.Errorf("load active test set for rejudge: %w", err)
		}

		subs, err := q.LockProblemSubmissionsForRejudge(ctx, problemID)
		if err != nil {
			return fmt.Errorf("lock problem submissions for rejudge: %w", err)
		}

		// Filter out submissions currently mid-execution under a live lease,
		// resetting PENDING/FINISHED submissions into this batch cleanly.
		eligible := make([]sqldb.LockProblemSubmissionsForRejudgeRow, 0, len(subs))
		for _, sub := range subs {
			if sub.Status == "COMPILING" || sub.Status == "RUNNING" || sub.Status == "JUDGING" {
				continue
			}
			eligible = append(eligible, sub)
		}

		pidCopy := problemID
		batch, err := q.CreateRejudgeBatch(ctx, sqldb.CreateRejudgeBatchParams{
			ProblemID:   &pidCopy,
			TestsetID:   prob.ActiveTestsetID,
			RequestedBy: actorID,
			TotalCount:  int32(len(eligible)),
		})
		if err != nil {
			return fmt.Errorf("create rejudge batch: %w", err)
		}
		batchID = batch.ID

		if len(eligible) == 0 {
			if err := q.FinishEmptyRejudgeBatch(ctx, batchID); err != nil {
				return fmt.Errorf("finish empty rejudge batch: %w", err)
			}
			return nil
		}

		batchUUID := pgtype.UUID{Bytes: batchID, Valid: true}
		for _, sub := range eligible {
			seq := sub.JudgeAttemptSeq
			if sub.Status == "FINISHED" && seq == 0 {
				if err := snapshotInitialAttemptTx(ctx, q, sub.ID, sub.TestsetID, sub.Verdict, sub.PassedCount, sub.TotalCount, sub.TimeMs, sub.MemoryKb, sub.CompileLog, sub.JudgeEnvVersion, sub.CreatedAt, sub.FinishedAt); err != nil {
					return err
				}
				seq = 1
			}
			if _, err := q.ResetSubmissionForRejudge(ctx, sqldb.ResetSubmissionForRejudgeParams{
				ID:               sub.ID,
				TotalCount:       activeTS.CaseCount,
				ProblemVersionID: prob.ActiveVersionID,
				TestsetID:        prob.ActiveTestsetID,
				RejudgeBatchID:   batchUUID,
				JudgeAttemptSeq:  seq,
			}); err != nil {
				return fmt.Errorf("reset problem submission %s for rejudge: %w", sub.ID, err)
			}
			if err := p.enqueueJudgeTx(ctx, q, sub.ID, "rejudge"); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return RejudgeBatch{}, err
	}
	p.notifyOutbox()
	return p.GetRejudgeBatch(ctx, batchID)
}

func (p *Postgres) GetRejudgeBatch(ctx context.Context, batchID uuid.UUID) (RejudgeBatch, error) {
	row, err := p.q.GetRejudgeBatchByID(ctx, batchID)
	if errors.Is(err, pgx.ErrNoRows) {
		return RejudgeBatch{}, ErrNotFound
	}
	if err != nil {
		return RejudgeBatch{}, fmt.Errorf("get rejudge batch: %w", err)
	}
	return dbRejudgeBatchRowToBatch(row), nil
}

func (p *Postgres) ListRejudgeBatches(ctx context.Context, page, pageSize int) (ListRejudgeBatchesResult, error) {
	total, err := p.q.CountRejudgeBatches(ctx)
	if err != nil {
		return ListRejudgeBatchesResult{}, fmt.Errorf("count rejudge batches: %w", err)
	}
	rows, err := p.q.ListRejudgeBatches(ctx, sqldb.ListRejudgeBatchesParams{
		PageOffset: int32((page - 1) * pageSize),
		PageSize:   int32(pageSize),
	})
	if err != nil {
		return ListRejudgeBatchesResult{}, fmt.Errorf("list rejudge batches: %w", err)
	}
	items := make([]RejudgeBatch, 0, len(rows))
	for _, row := range rows {
		items = append(items, dbRejudgeBatchRowToBatch(sqldb.GetRejudgeBatchByIDRow(row)))
	}
	return ListRejudgeBatchesResult{Items: items, Total: int(total)}, nil
}

func (p *Postgres) GetQueueOverviewDB(ctx context.Context) (QueueOverviewDB, error) {
	row, err := p.q.GetQueueOverviewDB(ctx)
	if err != nil {
		return QueueOverviewDB{}, fmt.Errorf("get queue overview db: %w", err)
	}
	return QueueOverviewDB{
		OutboxUnpublished: row.OutboxUnpublished,
		ExpiredLeases:     row.ExpiredLeases,
		StatusCounts: QueueStatusCounts{
			Pending:   row.StatusPending,
			Compiling: row.StatusCompiling,
			Running:   row.StatusRunning,
			Judging:   row.StatusJudging,
			Finished:  row.StatusFinished,
			Cancelled: row.StatusCancelled,
		},
		PriorityCounts: QueuePriorityCounts{
			Contest:  row.PriorityContest,
			Realtime: row.PriorityRealtime,
			Rejudge:  row.PriorityRejudge,
		},
	}, nil
}

func dbRejudgeBatchRowToBatch(row sqldb.GetRejudgeBatchByIDRow) RejudgeBatch {
	batch := RejudgeBatch{
		ID:             row.ID,
		ProblemID:      row.ProblemID,
		ProblemCode:    stringPtrValue(row.ProblemCode),
		ProblemTitle:   stringPtrValue(row.ProblemTitle),
		TestSetID:      pgtypeToUUIDPtr(row.TestsetID),
		RequestedBy:    row.RequestedBy,
		TotalCount:     row.TotalCount,
		CompletedCount: row.CompletedCount,
		Status:         row.Status,
		CreatedAt:      row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		batch.FinishedAt = &finished
	}
	return batch
}

func snapshotInitialAttemptTx(
	ctx context.Context,
	q *sqldb.Queries,
	submissionID uuid.UUID,
	testsetID pgtype.UUID,
	verdict *string,
	passedCount *int32,
	totalCount int32,
	timeMs, memoryKb *int32,
	compileLog, judgeEnvVersion *string,
	startedAt, finishedAt pgtype.Timestamptz,
) error {
	resultRows, err := q.ListSubmissionTestResults(ctx, submissionID)
	if err != nil {
		return fmt.Errorf("load prior submission test results: %w", err)
	}
	results := make([]SubmissionTestResult, 0, len(resultRows))
	for _, r := range resultRows {
		results = append(results, SubmissionTestResult{
			Ordinal:  r.Ordinal,
			IsSample: r.IsSample,
			Verdict:  r.Verdict,
			TimeMs:   r.TimeMs,
			MemoryKb: r.MemoryKb,
		})
	}
	encoded, err := json.Marshal(results)
	if err != nil {
		return fmt.Errorf("marshal attempt snapshot: %w", err)
	}
	if err := q.EnsureInitialAttemptSnapshot(ctx, sqldb.EnsureInitialAttemptSnapshotParams{
		SubmissionID:    submissionID,
		AttemptNo:       1,
		TestsetID:       testsetID,
		Verdict:         verdict,
		PassedCount:     passedCount,
		TotalCount:      totalCount,
		TimeMs:          timeMs,
		MemoryKb:        memoryKb,
		CompileLog:      compileLog,
		JudgeEnvVersion: judgeEnvVersion,
		ResultsJson:     encoded,
		StartedAt:       startedAt,
		FinishedAt:      finishedAt,
	}); err != nil {
		return fmt.Errorf("snapshot initial judge attempt: %w", err)
	}
	return nil
}

// enqueueJudgeTx records the judge request in the transactional outbox. Without a relay (REDIS_URL
// unset) workers poll PostgreSQL directly, so nothing is written and the "unpublished backlog" shown
// in /admin/system keeps reflecting real work instead of every submission ever made.
func (p *Postgres) enqueueJudgeTx(ctx context.Context, q *sqldb.Queries, submissionID uuid.UUID, priority string) error {
	if !p.outboxEnabled {
		return nil
	}
	return insertSubmissionOutboxTx(ctx, q, submissionID, priority)
}

func insertSubmissionOutboxTx(ctx context.Context, q *sqldb.Queries, submissionID uuid.UUID, priority string) error {
	payload, err := buildSubmissionOutboxPayload(submissionID, priority)
	if err != nil {
		return fmt.Errorf("marshal submission outbox payload: %w", err)
	}
	if _, err := q.InsertOutboxEvent(ctx, sqldb.InsertOutboxEventParams{
		Topic:   outboxTopicForPriority(priority),
		Payload: payload,
	}); err != nil {
		return fmt.Errorf("insert submission outbox event: %w", err)
	}
	return nil
}
