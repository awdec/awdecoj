package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	sqldb "github.com/awdec/modern-oj/internal/store/db"
	"github.com/awdec/modern-oj/internal/testset"
)

const (
	problemsCodeConstraint = "problems_code_key"
	problemsSlugConstraint = "problems_slug_key"
	maxSampleReadBytes     = 1 << 20
)

func mapProblemUniqueViolation(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != pgUniqueViolation {
		return err
	}
	switch pgErr.ConstraintName {
	case problemsCodeConstraint:
		return ErrProblemCodeTaken
	case problemsSlugConstraint:
		return ErrProblemSlugTaken
	default:
		return err
	}
}

func (p *Postgres) loadPublicSamples(ctx context.Context, problemID int64, hasActiveTestSet bool) ([]Sample, error) {
	if p.objects != nil && hasActiveTestSet {
		manifests, err := p.q.ListActiveSampleManifests(ctx, problemID)
		if err != nil {
			return nil, fmt.Errorf("list active sample manifests: %w", err)
		}
		if len(manifests) > 0 {
			return p.readSamplesFromObjectStore(ctx, manifests)
		}
		// If the problem already has a READY active test set with zero samples,
		// do not fall back to legacy test_cases.
		detail, detailErr := p.q.GetAdminProblemByID(ctx, problemID)
		if detailErr == nil && detail.ActiveTestsetID.Valid {
			tsID := uuid.UUID(detail.ActiveTestsetID.Bytes)
			ts, tsErr := p.q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
				ID:        tsID,
				ProblemID: problemID,
			})
			if tsErr == nil && ts.Status == "READY" {
				return []Sample{}, nil
			}
		}
	}

	sampleRows, err := p.q.ListSampleCases(ctx, problemID)
	if err != nil {
		return nil, fmt.Errorf("list sample cases: %w", err)
	}
	samples := make([]Sample, 0, len(sampleRows))
	for _, sample := range sampleRows {
		samples = append(samples, Sample{Input: sample.InputText, Output: sample.ExpectedOutputText})
	}
	return samples, nil
}

func (p *Postgres) readSamplesFromObjectStore(ctx context.Context, manifests []sqldb.ListActiveSampleManifestsRow) ([]Sample, error) {
	samples := make([]Sample, 0, len(manifests))
	for _, m := range manifests {
		input, err := p.readObjectText(ctx, m.InputObjectKey)
		if err != nil {
			return nil, fmt.Errorf("read sample %d input: %w", m.Ordinal, err)
		}
		output, err := p.readObjectText(ctx, m.OutputObjectKey)
		if err != nil {
			return nil, fmt.Errorf("read sample %d output: %w", m.Ordinal, err)
		}
		samples = append(samples, Sample{Input: input, Output: output})
	}
	return samples, nil
}

func (p *Postgres) readObjectText(ctx context.Context, key string) (string, error) {
	reader, err := p.objects.Get(ctx, key)
	if err != nil {
		return "", err
	}
	defer reader.Close()
	data, err := io.ReadAll(io.LimitReader(reader, maxSampleReadBytes))
	if err != nil {
		return "", err
	}
	return string(data), nil
}

func (p *Postgres) ListAdminProblems(ctx context.Context, params ListAdminProblemsParams) (ListAdminProblemsResult, error) {
	query := escapeLikePattern(params.Query)
	total, err := p.q.CountAdminProblems(ctx, sqldb.CountAdminProblemsParams{
		Visibility: params.Visibility,
		Query:      query,
	})
	if err != nil {
		return ListAdminProblemsResult{}, fmt.Errorf("count admin problems: %w", err)
	}
	rows, err := p.q.ListAdminProblems(ctx, sqldb.ListAdminProblemsParams{
		Visibility: params.Visibility,
		Query:      query,
		PageOffset: int32((params.Page - 1) * params.PageSize),
		PageSize:   int32(params.PageSize),
	})
	if err != nil {
		return ListAdminProblemsResult{}, fmt.Errorf("list admin problems: %w", err)
	}

	items := make([]AdminProblemListItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, AdminProblemListItem{
			ID:                      row.ID,
			Code:                    row.Code,
			Slug:                    row.Slug,
			Title:                   row.Title,
			Difficulty:              row.Difficulty,
			Visibility:              row.Visibility,
			Tags:                    nonNilTags(row.Tags),
			TimeLimitMs:             row.TimeLimitMs,
			MemoryLimitMb:           row.MemoryLimitMb,
			ActiveVersionID:         pgtypeToUUIDPtr(row.ActiveVersionID),
			ActiveVersionNum:        row.ActiveVersionNum,
			ActiveTestsetID:         pgtypeToUUIDPtr(row.ActiveTestsetID),
			ActiveTestsetVersionNum: row.ActiveTestsetVersionNum,
			ActiveTestsetCaseCount:  row.ActiveTestsetCaseCount,
			CreatedAt:               row.CreatedAt.Time,
		})
	}
	return ListAdminProblemsResult{Items: items, Total: int(total)}, nil
}

func (p *Postgres) CreateAdminProblem(ctx context.Context, params CreateAdminProblemParams) (AdminProblemDetail, error) {
	tags := nonNilTags(params.Tags)
	var problemID int64
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		created, err := q.CreateAdminProblem(ctx, sqldb.CreateAdminProblemParams{
			Code:          params.Code,
			Slug:          params.Slug,
			Title:         params.Title,
			Difficulty:    params.Difficulty,
			Tags:          tags,
			StatementMd:   params.StatementMD,
			TimeLimitMs:   params.TimeLimitMs,
			MemoryLimitMb: params.MemoryLimitMb,
		})
		if err != nil {
			if mapped := mapProblemUniqueViolation(err); mapped != err {
				return mapped
			}
			return fmt.Errorf("create problem: %w", err)
		}
		problemID = created.ID

		ver, err := q.InsertProblemVersion(ctx, sqldb.InsertProblemVersionParams{
			ProblemID:     created.ID,
			VersionNum:    1,
			StatementMd:   params.StatementMD,
			TimeLimitMs:   params.TimeLimitMs,
			MemoryLimitKb: params.MemoryLimitMb * 1024,
			CreatedBy:     params.CreatedBy,
		})
		if err != nil {
			return fmt.Errorf("create initial problem version: %w", err)
		}

		if err := q.SetAdminProblemActiveVersion(ctx, sqldb.SetAdminProblemActiveVersionParams{
			ID:              created.ID,
			ActiveVersionID: pgtype.UUID{Bytes: ver.ID, Valid: true},
		}); err != nil {
			return fmt.Errorf("set active problem version: %w", err)
		}

		for _, tag := range tags {
			if err := q.UpsertProblemTag(ctx, sqldb.UpsertProblemTagParams{
				Name:      tag,
				CreatedBy: uuidToPgtype(&params.CreatedBy),
			}); err != nil {
				return fmt.Errorf("upsert problem tag %q: %w", tag, err)
			}
		}
		return nil
	})
	if err != nil {
		return AdminProblemDetail{}, err
	}
	return p.GetAdminProblem(ctx, problemID)
}

func (p *Postgres) GetAdminProblem(ctx context.Context, id int64) (AdminProblemDetail, error) {
	row, err := p.q.GetAdminProblemByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return AdminProblemDetail{}, ErrNotFound
	}
	if err != nil {
		return AdminProblemDetail{}, fmt.Errorf("get admin problem: %w", err)
	}

	versionRows, err := p.q.ListProblemVersions(ctx, id)
	if err != nil {
		return AdminProblemDetail{}, fmt.Errorf("list problem versions: %w", err)
	}
	versions := make([]AdminProblemVersion, 0, len(versionRows))
	for _, v := range versionRows {
		memMb := v.MemoryLimitKb / 1024
		if memMb < 1 {
			memMb = 1
		}
		versions = append(versions, AdminProblemVersion{
			ID:            v.ID,
			VersionNum:    v.VersionNum,
			StatementMD:   v.StatementMd,
			TimeLimitMs:   v.TimeLimitMs,
			MemoryLimitMb: memMb,
			CreatedBy:     v.CreatedBy,
			CreatedAt:     v.CreatedAt.Time,
		})
	}

	tsRows, err := p.q.ListProblemTestSets(ctx, id)
	if err != nil {
		return AdminProblemDetail{}, fmt.Errorf("list problem test sets: %w", err)
	}
	manifestRows, err := p.q.ListTestSetManifestsByProblem(ctx, id)
	if err != nil {
		return AdminProblemDetail{}, fmt.Errorf("list problem manifests: %w", err)
	}
	manifestsBySet := make(map[uuid.UUID][]AdminTestCaseManifest)
	for _, m := range manifestRows {
		manifestsBySet[m.TestsetID] = append(manifestsBySet[m.TestsetID], AdminTestCaseManifest{
			Ordinal:      m.Ordinal,
			IsSample:     m.IsSample,
			InputBytes:   m.InputBytes,
			OutputBytes:  m.OutputBytes,
			InputSHA256:  m.InputSha256,
			OutputSHA256: m.OutputSha256,
		})
	}

	testSets := make([]AdminTestSet, 0, len(tsRows))
	for _, ts := range tsRows {
		manifests := manifestsBySet[ts.ID]
		if manifests == nil {
			manifests = []AdminTestCaseManifest{}
		}
		testSets = append(testSets, AdminTestSet{
			ID:                     ts.ID,
			VersionNum:             ts.VersionNum,
			CaseCount:              ts.CaseCount,
			TotalUncompressedBytes: ts.TotalUncompressedBytes,
			ArchiveSHA256:          ts.ArchiveSha256,
			CheckerType:            ts.CheckerType,
			CheckerConfig:          decodeCheckerConfig(ts.CheckerType, ts.CheckerConfig),
			Status:                 ts.Status,
			CreatedBy:              ts.CreatedBy,
			CreatedAt:              ts.CreatedAt.Time,
			Manifests:              manifests,
		})
	}

	samples, err := p.loadPublicSamples(ctx, row.ID, row.ActiveTestsetID.Valid)
	if err != nil {
		return AdminProblemDetail{}, err
	}

	return AdminProblemDetail{
		ID:              row.ID,
		Code:            row.Code,
		Slug:            row.Slug,
		Title:           row.Title,
		Difficulty:      row.Difficulty,
		Visibility:      row.Visibility,
		Tags:            nonNilTags(row.Tags),
		StatementMD:     row.StatementMd,
		TimeLimitMs:     row.TimeLimitMs,
		MemoryLimitMb:   row.MemoryLimitMb,
		Published:       row.Published,
		ActiveVersionID: pgtypeToUUIDPtr(row.ActiveVersionID),
		ActiveTestsetID: pgtypeToUUIDPtr(row.ActiveTestsetID),
		CreatedAt:       row.CreatedAt.Time,
		Versions:        versions,
		TestSets:        testSets,
		Samples:         samples,
	}, nil
}

func (p *Postgres) UpdateAdminProblem(ctx context.Context, params UpdateAdminProblemParams) (AdminProblemDetail, error) {
	tags := nonNilTags(params.Tags)
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		locked, err := q.LockAdminProblem(ctx, params.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock admin problem: %w", err)
		}

		nextVerNum, err := q.GetNextProblemVersionNum(ctx, params.ID)
		if err != nil {
			return fmt.Errorf("get next problem version: %w", err)
		}
		ver, err := q.InsertProblemVersion(ctx, sqldb.InsertProblemVersionParams{
			ProblemID:     params.ID,
			VersionNum:    nextVerNum,
			StatementMd:   params.StatementMD,
			TimeLimitMs:   params.TimeLimitMs,
			MemoryLimitKb: params.MemoryLimitMb * 1024,
			CreatedBy:     params.UpdatedBy,
		})
		if err != nil {
			return fmt.Errorf("insert problem version: %w", err)
		}

		if err := q.UpdateAdminProblem(ctx, sqldb.UpdateAdminProblemParams{
			ID:              params.ID,
			Title:           params.Title,
			Difficulty:      params.Difficulty,
			Tags:            tags,
			StatementMd:     params.StatementMD,
			TimeLimitMs:     params.TimeLimitMs,
			MemoryLimitMb:   params.MemoryLimitMb,
			ActiveVersionID: pgtype.UUID{Bytes: ver.ID, Valid: true},
		}); err != nil {
			return fmt.Errorf("update admin problem: %w", err)
		}

		for _, tag := range tags {
			if err := q.UpsertProblemTag(ctx, sqldb.UpsertProblemTagParams{
				Name:      tag,
				CreatedBy: uuidToPgtype(&params.UpdatedBy),
			}); err != nil {
				return fmt.Errorf("upsert problem tag %q: %w", tag, err)
			}
		}

		if params.SampleOrdinals != nil && locked.ActiveTestsetID.Valid {
			tsID := uuid.UUID(locked.ActiveTestsetID.Bytes)
			if err := applySampleOrdinalsTx(ctx, q, params.ID, tsID, *params.SampleOrdinals); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return AdminProblemDetail{}, err
	}
	return p.GetAdminProblem(ctx, params.ID)
}

func (p *Postgres) PublishAdminProblem(ctx context.Context, id int64, visibility string) (AdminProblemDetail, error) {
	if visibility == "" {
		visibility = "PUBLIC"
	}
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		locked, err := q.LockAdminProblem(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock problem for publish: %w", err)
		}
		if !locked.ActiveVersionID.Valid || !locked.ActiveTestsetID.Valid {
			return ErrMissingActiveTestSet
		}
		tsID := uuid.UUID(locked.ActiveTestsetID.Bytes)
		ts, err := q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
			ID:        tsID,
			ProblemID: id,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrMissingActiveTestSet
		}
		if err != nil {
			return fmt.Errorf("get active test set for publish: %w", err)
		}
		if ts.Status != "READY" || ts.CaseCount <= 0 {
			return ErrMissingActiveTestSet
		}
		if err := q.SetAdminProblemVisibility(ctx, sqldb.SetAdminProblemVisibilityParams{
			ID:         id,
			Visibility: visibility,
		}); err != nil {
			return fmt.Errorf("set problem visibility: %w", err)
		}
		return nil
	})
	if err != nil {
		return AdminProblemDetail{}, err
	}
	return p.GetAdminProblem(ctx, id)
}

func (p *Postgres) ArchiveAdminProblem(ctx context.Context, id int64) (AdminProblemDetail, error) {
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		if _, err := q.LockAdminProblem(ctx, id); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return fmt.Errorf("lock problem for archive: %w", err)
		}
		if err := q.SetAdminProblemVisibility(ctx, sqldb.SetAdminProblemVisibilityParams{
			ID:         id,
			Visibility: "ARCHIVED",
		}); err != nil {
			return fmt.Errorf("archive problem: %w", err)
		}
		return nil
	})
	if err != nil {
		return AdminProblemDetail{}, err
	}
	return p.GetAdminProblem(ctx, id)
}

func (p *Postgres) UploadAdminProblemTestSetZIP(ctx context.Context, problemID int64, userID uuid.UUID, archive io.Reader, sampleOrdinals []int32, checker *TestSetCheckerOptions) (AdminTestSet, error) {
	if p.objects == nil {
		return AdminTestSet{}, fmt.Errorf("object store is not configured")
	}
	var checkerType string
	var checkerCfgRaw []byte
	if checker != nil {
		var err error
		checkerType, checkerCfgRaw, _, err = NormalizeTestSetChecker(checker.CheckerType, checker.CheckerConfig)
		if err != nil {
			return AdminTestSet{}, fmt.Errorf("%w: %v", ErrInvalidTestSet, err)
		}
	}
	if _, err := p.q.GetAdminProblemByID(ctx, problemID); errors.Is(err, pgx.ErrNoRows) {
		return AdminTestSet{}, ErrNotFound
	} else if err != nil {
		return AdminTestSet{}, fmt.Errorf("check problem for zip upload: %w", err)
	}

	result, err := testset.ImportZIP(ctx, p.pool, p.objects, testset.ImportParams{
		ProblemID: problemID,
		CreatedBy: userID,
		Archive:   archive,
	})
	if err != nil {
		return AdminTestSet{}, fmt.Errorf("%w: %v", ErrInvalidTestSet, err)
	}

	if len(sampleOrdinals) > 0 || checker != nil {
		if err := p.inTx(ctx, func(q *sqldb.Queries) error {
			if len(sampleOrdinals) > 0 {
				if err := applySampleOrdinalsTx(ctx, q, problemID, result.TestSetID, sampleOrdinals); err != nil {
					return err
				}
			}
			if checker != nil {
				if err := q.SetTestSetChecker(ctx, sqldb.SetTestSetCheckerParams{
					ID:            result.TestSetID,
					ProblemID:     problemID,
					CheckerType:   checkerType,
					CheckerConfig: checkerCfgRaw,
				}); err != nil {
					return fmt.Errorf("set test set checker: %w", err)
				}
			}
			return nil
		}); err != nil {
			return AdminTestSet{}, err
		}
	}
	return p.loadAdminTestSet(ctx, problemID, result.TestSetID)
}

func (p *Postgres) UploadAdminProblemTestSetCases(ctx context.Context, problemID int64, userID uuid.UUID, cases []testset.Case, checker *TestSetCheckerOptions) (AdminTestSet, error) {
	if p.objects == nil {
		return AdminTestSet{}, fmt.Errorf("object store is not configured")
	}
	var checkerType string
	var checkerCfgRaw []byte
	if checker != nil {
		var err error
		checkerType, checkerCfgRaw, _, err = NormalizeTestSetChecker(checker.CheckerType, checker.CheckerConfig)
		if err != nil {
			return AdminTestSet{}, fmt.Errorf("%w: %v", ErrInvalidTestSet, err)
		}
	}
	if _, err := p.q.GetAdminProblemByID(ctx, problemID); errors.Is(err, pgx.ErrNoRows) {
		return AdminTestSet{}, ErrNotFound
	} else if err != nil {
		return AdminTestSet{}, fmt.Errorf("check problem for inline testset: %w", err)
	}

	result, err := testset.ImportCases(ctx, p.pool, p.objects, testset.ImportCasesParams{
		ProblemID: problemID,
		CreatedBy: userID,
		Cases:     cases,
	})
	if err != nil {
		return AdminTestSet{}, fmt.Errorf("%w: %v", ErrInvalidTestSet, err)
	}
	if checker != nil {
		if err := p.inTx(ctx, func(q *sqldb.Queries) error {
			if err := q.SetTestSetChecker(ctx, sqldb.SetTestSetCheckerParams{
				ID:            result.TestSetID,
				ProblemID:     problemID,
				CheckerType:   checkerType,
				CheckerConfig: checkerCfgRaw,
			}); err != nil {
				return fmt.Errorf("set inline test set checker: %w", err)
			}
			return nil
		}); err != nil {
			return AdminTestSet{}, err
		}
	}
	return p.loadAdminTestSet(ctx, problemID, result.TestSetID)
}

func (p *Postgres) loadAdminTestSet(ctx context.Context, problemID int64, testSetID uuid.UUID) (AdminTestSet, error) {
	ts, err := p.q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
		ID:        testSetID,
		ProblemID: problemID,
	})
	if err != nil {
		return AdminTestSet{}, fmt.Errorf("load uploaded test set: %w", err)
	}
	manifestRows, err := p.q.ListTestSetManifestsForArchive(ctx, testSetID)
	if err != nil {
		return AdminTestSet{}, fmt.Errorf("load uploaded test set manifests: %w", err)
	}
	manifests := make([]AdminTestCaseManifest, 0, len(manifestRows))
	for _, m := range manifestRows {
		manifests = append(manifests, AdminTestCaseManifest{
			Ordinal:      m.Ordinal,
			IsSample:     m.IsSample,
			InputBytes:   m.InputBytes,
			OutputBytes:  m.OutputBytes,
			InputSHA256:  m.InputSha256,
			OutputSHA256: m.OutputSha256,
		})
	}
	return AdminTestSet{
		ID:                     ts.ID,
		VersionNum:             ts.VersionNum,
		CaseCount:              ts.CaseCount,
		TotalUncompressedBytes: ts.TotalUncompressedBytes,
		ArchiveSHA256:          ts.ArchiveSha256,
		CheckerType:            ts.CheckerType,
		CheckerConfig:          decodeCheckerConfig(ts.CheckerType, ts.CheckerConfig),
		Status:                 ts.Status,
		CreatedBy:              ts.CreatedBy,
		CreatedAt:              ts.CreatedAt.Time,
		Manifests:              manifests,
	}, nil
}

func (p *Postgres) ActivateAdminProblemTestSet(ctx context.Context, problemID int64, testSetID uuid.UUID, sampleOrdinals *[]int32, checker *TestSetCheckerOptions) (AdminProblemDetail, error) {
	var checkerType string
	var checkerCfgRaw []byte
	if checker != nil {
		var err error
		checkerType, checkerCfgRaw, _, err = NormalizeTestSetChecker(checker.CheckerType, checker.CheckerConfig)
		if err != nil {
			return AdminProblemDetail{}, fmt.Errorf("%w: %v", ErrInvalidTestSet, err)
		}
	}
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		if _, err := q.LockAdminProblem(ctx, problemID); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return fmt.Errorf("lock problem for activate testset: %w", err)
		}
		ts, err := q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
			ID:        testSetID,
			ProblemID: problemID,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("get test set for activation: %w", err)
		}
		if ts.Status != "READY" || ts.CaseCount <= 0 {
			return ErrTestSetNotReady
		}
		if sampleOrdinals != nil {
			if err := applySampleOrdinalsTx(ctx, q, problemID, testSetID, *sampleOrdinals); err != nil {
				return err
			}
		}
		if checker != nil {
			if err := q.SetTestSetChecker(ctx, sqldb.SetTestSetCheckerParams{
				ID:            testSetID,
				ProblemID:     problemID,
				CheckerType:   checkerType,
				CheckerConfig: checkerCfgRaw,
			}); err != nil {
				return fmt.Errorf("update test set checker on activate: %w", err)
			}
		}
		if err := q.ActivateProblemTestSet(ctx, sqldb.ActivateProblemTestSetParams{
			ID:        problemID,
			TestsetID: pgtype.UUID{Bytes: testSetID, Valid: true},
		}); err != nil {
			return fmt.Errorf("activate test set: %w", err)
		}
		return nil
	})
	if err != nil {
		return AdminProblemDetail{}, err
	}
	return p.GetAdminProblem(ctx, problemID)
}

func applySampleOrdinalsTx(ctx context.Context, q *sqldb.Queries, problemID int64, testSetID uuid.UUID, ordinals []int32) error {
	ts, err := q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
		ID:        testSetID,
		ProblemID: problemID,
	})
	if err != nil {
		return fmt.Errorf("load test set for sample update: %w", err)
	}
	seen := make(map[int32]bool, len(ordinals))
	cleaned := make([]int32, 0, len(ordinals))
	for _, ord := range ordinals {
		if ord < 1 || ord > ts.CaseCount {
			return fmt.Errorf("%w: sample ordinal %d out of range [1, %d]", ErrInvalidTestSet, ord, ts.CaseCount)
		}
		if !seen[ord] {
			seen[ord] = true
			cleaned = append(cleaned, ord)
		}
	}
	if err := q.ResetTestSetSamples(ctx, testSetID); err != nil {
		return fmt.Errorf("reset test set samples: %w", err)
	}
	if len(cleaned) > 0 {
		if err := q.MarkTestSetSamples(ctx, sqldb.MarkTestSetSamplesParams{
			TestsetID: testSetID,
			Ordinals:  cleaned,
		}); err != nil {
			return fmt.Errorf("mark test set samples: %w", err)
		}
	}
	return nil
}

func (p *Postgres) CreateSolutionVerification(ctx context.Context, params CreateSolutionVerificationParams) (SolutionVerification, error) {
	problem, err := p.q.GetAdminProblemByID(ctx, params.ProblemID)
	if errors.Is(err, pgx.ErrNoRows) {
		return SolutionVerification{}, ErrNotFound
	}
	if err != nil {
		return SolutionVerification{}, fmt.Errorf("get problem for verification: %w", err)
	}

	var targetTestSetID uuid.UUID
	if params.TestSetID != nil {
		targetTestSetID = *params.TestSetID
	} else if problem.ActiveTestsetID.Valid {
		targetTestSetID = uuid.UUID(problem.ActiveTestsetID.Bytes)
	} else {
		return SolutionVerification{}, ErrMissingActiveTestSet
	}

	ts, err := p.q.GetProblemTestSetByID(ctx, sqldb.GetProblemTestSetByIDParams{
		ID:        targetTestSetID,
		ProblemID: params.ProblemID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return SolutionVerification{}, ErrNotFound
	}
	if err != nil {
		return SolutionVerification{}, fmt.Errorf("get test set for verification: %w", err)
	}
	if ts.Status != "READY" || ts.CaseCount <= 0 {
		return SolutionVerification{}, ErrTestSetNotReady
	}

	row, err := p.q.CreateSolutionVerification(ctx, sqldb.CreateSolutionVerificationParams{
		ProblemID:        params.ProblemID,
		ProblemVersionID: problem.ActiveVersionID,
		TestsetID:        targetTestSetID,
		RequestedBy:      params.RequestedBy,
		Language:         params.Language,
		SourceCode:       params.SourceCode,
		TimeLimitMs:      problem.TimeLimitMs,
		MemoryLimitMb:    problem.MemoryLimitMb,
		TotalCount:       ts.CaseCount,
	})
	if err != nil {
		return SolutionVerification{}, fmt.Errorf("create solution verification: %w", err)
	}
	return dbVerificationToVerification(sqldb.GetSolutionVerificationRow(row))
}

func (p *Postgres) GetSolutionVerification(ctx context.Context, problemID int64, verificationID uuid.UUID) (SolutionVerification, error) {
	row, err := p.q.GetSolutionVerification(ctx, sqldb.GetSolutionVerificationParams{
		ID:        verificationID,
		ProblemID: problemID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return SolutionVerification{}, ErrNotFound
	}
	if err != nil {
		return SolutionVerification{}, fmt.Errorf("get solution verification: %w", err)
	}
	return dbVerificationToVerification(row)
}

func dbVerificationToVerification(row sqldb.GetSolutionVerificationRow) (SolutionVerification, error) {
	cases := []SolutionVerificationCase{}
	if len(row.ResultsJson) > 0 {
		if err := json.Unmarshal(row.ResultsJson, &cases); err != nil {
			return SolutionVerification{}, fmt.Errorf("decode verification cases: %w", err)
		}
	}
	v := SolutionVerification{
		ID:               row.ID,
		ProblemID:        row.ProblemID,
		ProblemVersionID: pgtypeToUUIDPtr(row.ProblemVersionID),
		TestSetID:        row.TestsetID,
		Language:         row.Language,
		Status:           row.Status,
		Verdict:          row.Verdict,
		PassedCount:      row.PassedCount,
		TotalCount:       row.TotalCount,
		MaxTimeMs:        row.MaxTimeMs,
		MaxMemoryKb:      row.MaxMemoryKb,
		CompileLog:       row.CompileLog,
		JudgeEnvVersion:  row.JudgeEnvVersion,
		Cases:            cases,
		CreatedAt:        row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		v.FinishedAt = &finished
	}
	return v, nil
}

func (p *Postgres) ListAdminTags(ctx context.Context) ([]AdminTag, error) {
	rows, err := p.q.ListAdminTags(ctx)
	if err != nil {
		return nil, fmt.Errorf("list admin tags: %w", err)
	}
	tags := make([]AdminTag, 0, len(rows))
	for _, row := range rows {
		tags = append(tags, AdminTag{
			Name:         row.Name,
			ProblemCount: int(row.ProblemCount),
			CreatedAt:    row.CreatedAt.Time,
		})
	}
	return tags, nil
}

func (p *Postgres) CreateAdminTag(ctx context.Context, name string, createdBy uuid.UUID) (AdminTag, error) {
	affected, err := p.q.CreateProblemTag(ctx, sqldb.CreateProblemTagParams{
		Name:      name,
		CreatedBy: uuidToPgtype(&createdBy),
	})
	if err != nil {
		return AdminTag{}, fmt.Errorf("create admin tag: %w", err)
	}
	if affected == 0 {
		return AdminTag{}, ErrTagExists
	}
	tags, err := p.ListAdminTags(ctx)
	if err != nil {
		return AdminTag{}, err
	}
	for _, tag := range tags {
		if tag.Name == name {
			return tag, nil
		}
	}
	return AdminTag{}, fmt.Errorf("created tag %q not found", name)
}

func nonNilTags(tags []string) []string {
	if len(tags) == 0 {
		return []string{}
	}
	out := make([]string, 0, len(tags))
	for _, t := range tags {
		trimmed := strings.TrimSpace(t)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func pgtypeToUUIDPtr(id pgtype.UUID) *uuid.UUID {
	if !id.Valid {
		return nil
	}
	val := uuid.UUID(id.Bytes)
	return &val
}
