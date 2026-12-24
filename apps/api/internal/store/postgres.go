package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/awdec/modern-oj/internal/objstore"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

const (
	UserStatusSolved    = "SOLVED"
	UserStatusAttempted = "ATTEMPTED"
	UserStatusUntried   = "UNTRIED"
)

// Postgres implements Store on top of a pgx connection pool and sqlc queries.
type Postgres struct {
	pool          *pgxpool.Pool
	q             *sqldb.Queries
	objects       objstore.Store
	outboxRelay   *OutboxRelay
	outboxEnabled bool
	now           func() time.Time
}

func (p *Postgres) currentTime() time.Time {
	if p.now != nil {
		return p.now()
	}
	return time.Now()
}

func (p *Postgres) SetObjectStore(objects objstore.Store) {
	p.objects = objects
}

// SetOutboxRelay attaches the background relay and enables outbox writes. It must be called before
// the store serves requests; without it judge requests are only discoverable by DB polling.
func (p *Postgres) SetOutboxRelay(relay *OutboxRelay) {
	p.outboxRelay = relay
	p.outboxEnabled = relay != nil
}

func (p *Postgres) notifyOutbox() {
	if p.outboxRelay != nil {
		p.outboxRelay.Notify()
	}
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

var likePatternEscaper = strings.NewReplacer(
	`\`, `\\`,
	`%`, `\%`,
	`_`, `\_`,
)

func escapeLikePattern(value string) string {
	return likePatternEscaper.Replace(value)
}

func (p *Postgres) ListProblems(
	ctx context.Context,
	params ListProblemsParams,
) (ListProblemsResult, error) {
	query := escapeLikePattern(params.Query)
	difficulty := params.Difficulty
	filterTags := params.Tags
	if filterTags == nil {
		filterTags = []string{}
	}

	progressByProblem := map[int64]string{}
	solvedIDs := []int64{}
	if params.UserID != uuid.Nil {
		progressRows, progErr := p.q.ListProblemProgressForUser(ctx, params.UserID)
		if progErr != nil {
			return ListProblemsResult{}, fmt.Errorf("list problem progress: %w", progErr)
		}
		for _, pr := range progressRows {
			if pr.Solved {
				progressByProblem[pr.ProblemID] = UserStatusSolved
				solvedIDs = append(solvedIDs, pr.ProblemID)
			} else {
				progressByProblem[pr.ProblemID] = UserStatusAttempted
			}
		}
	} else if params.SessionTokenHash != "" {
		progressRows, progErr := p.q.ListProblemProgressForSession(ctx, params.SessionTokenHash)
		if progErr != nil {
			return ListProblemsResult{}, fmt.Errorf("list problem progress: %w", progErr)
		}
		for _, pr := range progressRows {
			if pr.Solved {
				progressByProblem[pr.ProblemID] = UserStatusSolved
				solvedIDs = append(solvedIDs, pr.ProblemID)
			} else {
				progressByProblem[pr.ProblemID] = UserStatusAttempted
			}
		}
	}

	// 与 total 共用一次聚合查询，保证筛选口径完全一致且不增加数据库往返。
	summaryCounts, err := p.q.CountProblems(ctx, sqldb.CountProblemsParams{
		SolvedIds:  solvedIDs,
		Query:      query,
		Difficulty: difficulty,
		Tags:       filterTags,
	})
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("count problems: %w", err)
	}

	rows, err := p.q.ListProblems(ctx, sqldb.ListProblemsParams{
		Query:      query,
		Difficulty: difficulty,
		Tags:       filterTags,
		PageOffset: int32((params.Page - 1) * params.PageSize),
		PageSize:   int32(params.PageSize),
	})
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("list problems: %w", err)
	}

	tagRows, err := p.q.ListProblemTags(ctx)
	if err != nil {
		return ListProblemsResult{}, fmt.Errorf("list problem tags: %w", err)
	}

	tags := make([]string, 0, len(tagRows))
	tagCounts := make(map[string]int, len(tagRows))
	for _, row := range tagRows {
		tags = append(tags, row.Tag)
		tagCounts[row.Tag] = int(row.Count)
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
		userStatus, ok := progressByProblem[row.ID]
		if !ok {
			userStatus = UserStatusUntried
		}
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
			UserStatus:    userStatus,
		})
	}

	return ListProblemsResult{
		Items:            items,
		Total:            int(summaryCounts.Total),
		SolvedCount:      int(summaryCounts.SolvedCount),
		Tags:             tags,
		TagCounts:        tagCounts,
		DifficultyCounts: counts,
	}, nil
}

// 图片鉴权只读当前公开版本，不为每张图片重复下载公开样例。
func (p *Postgres) GetPublishedStatement(ctx context.Context, slug string) (string, error) {
	row, err := p.q.GetPublishedProblemBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("get published statement: %w", err)
	}
	return row.StatementMd, nil
}

func (p *Postgres) GetProblem(ctx context.Context, slug string) (ProblemDetail, error) {
	row, err := p.q.GetPublishedProblemBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return ProblemDetail{}, ErrNotFound
	}
	if err != nil {
		return ProblemDetail{}, fmt.Errorf("get problem by slug: %w", err)
	}

	samples, err := p.loadPublicSamples(ctx, row.ID, row.ActiveTestsetID.Valid)
	if err != nil {
		return ProblemDetail{}, err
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
			UserStatus:    UserStatusUntried,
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
		JudgeMode:        params.JudgeMode,
		SourceCode:       params.SourceCode,
		SessionTokenHash: params.SessionTokenHash,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Submission{}, ErrNotFound
	}
	if err != nil {
		return Submission{}, fmt.Errorf("create submission: %w", err)
	}

	return Submission{
		ID:         row.ID,
		Username:   row.Username,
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

	resultRows, err := p.q.ListSubmissionTestResults(ctx, id)
	if err != nil {
		return Submission{}, fmt.Errorf("list submission test results: %w", err)
	}
	testResults := make([]SubmissionTestResult, 0, len(resultRows))
	for _, item := range resultRows {
		testResults = append(testResults, SubmissionTestResult{
			Ordinal:  item.Ordinal,
			IsSample: item.IsSample,
			Verdict:  item.Verdict,
			TimeMs:   item.TimeMs,
			MemoryKb: item.MemoryKb,
		})
	}

	submission := Submission{
		ID:              row.ID,
		Username:        row.Username,
		ProblemID:       row.ProblemID,
		ProblemCode:     row.ProblemCode,
		ProblemSlug:     row.ProblemSlug,
		ProblemTitle:    row.ProblemTitle,
		Language:        row.Language,
		SourceCode:      row.SourceCode,
		Status:          row.Status,
		Verdict:         row.Verdict,
		JudgeMode:       row.JudgeMode,
		PassedCount:     row.PassedCount,
		Score:           row.Score,
		TotalCount:      row.TotalCount,
		CurrentCase:     row.CurrentCase,
		TimeMs:          row.TimeMs,
		MemoryKb:        row.MemoryKb,
		CompileLog:      row.CompileLog,
		JudgeEnvVersion: row.JudgeEnvVersion,
		TestResults:     testResults,
		CreatedAt:       row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		submission.FinishedAt = &finished
	}

	return submission, nil
}

func (p *Postgres) ListSubmissions(
	ctx context.Context,
	params ListSubmissionsParams,
) (ListSubmissionsResult, error) {
	problemQuery := strings.TrimSpace(params.ProblemQuery)
	total, err := p.q.CountSubmissionsForSession(ctx, sqldb.CountSubmissionsForSessionParams{
		SessionTokenHash: params.SessionTokenHash,
		Username:         params.Username,
		ProblemSlug:      params.ProblemSlug,
		ProblemQuery:     problemQuery,
		Verdict:          params.Verdict,
		Language:         params.Language,
	})
	if err != nil {
		return ListSubmissionsResult{}, fmt.Errorf("count submissions: %w", err)
	}

	rows, err := p.q.ListSubmissionsForSession(ctx, sqldb.ListSubmissionsForSessionParams{
		SessionTokenHash: params.SessionTokenHash,
		Username:         params.Username,
		ProblemSlug:      params.ProblemSlug,
		ProblemQuery:     problemQuery,
		Verdict:          params.Verdict,
		Language:         params.Language,
		PageOffset:       int32((params.Page - 1) * params.PageSize),
		PageSize:         int32(params.PageSize),
	})
	if err != nil {
		return ListSubmissionsResult{}, fmt.Errorf("list submissions: %w", err)
	}

	items := make([]SubmissionListItem, 0, len(rows))
	for _, row := range rows {
		item := SubmissionListItem{
			ID:           row.ID,
			Username:     row.Username,
			ProblemID:    row.ProblemID,
			ProblemCode:  row.ProblemCode,
			ProblemSlug:  row.ProblemSlug,
			ProblemTitle: row.ProblemTitle,
			Language:     row.Language,
			Status:       row.Status,
			Verdict:      row.Verdict,
			JudgeMode:    row.JudgeMode,
			PassedCount:  row.PassedCount,
			Score:        row.Score,
			TotalCount:   row.TotalCount,
			CurrentCase:  row.CurrentCase,
			TimeMs:       row.TimeMs,
			MemoryKb:     row.MemoryKb,
			CreatedAt:    row.CreatedAt.Time,
		}
		if row.FinishedAt.Valid {
			finished := row.FinishedAt.Time
			item.FinishedAt = &finished
		}
		items = append(items, item)
	}

	return ListSubmissionsResult{
		Items: items,
		Total: int(total),
	}, nil
}

func (p *Postgres) CreateSampleRun(
	ctx context.Context,
	params CreateSampleRunParams,
) (SampleRun, error) {
	row, err := p.q.CreateSampleRun(ctx, sqldb.CreateSampleRunParams{
		ProblemID:        params.ProblemID,
		SessionTokenHash: params.SessionTokenHash,
		Language:         params.Language,
		SourceCode:       params.SourceCode,
		CustomInput:      params.CustomInput,
	})
	if err != nil {
		return SampleRun{}, fmt.Errorf("create sample run: %w", err)
	}
	return SampleRun{
		ID:        row.ID,
		ProblemID: params.ProblemID,
		Language:  params.Language,
		Status:    row.Status,
		Cases:     []SampleCaseResult{},
		CreatedAt: row.CreatedAt.Time,
	}, nil
}

func (p *Postgres) GetSampleRun(
	ctx context.Context,
	id uuid.UUID,
	sessionTokenHash string,
) (SampleRun, error) {
	row, err := p.q.GetSampleRunForSession(ctx, sqldb.GetSampleRunForSessionParams{
		ID:               id,
		SessionTokenHash: sessionTokenHash,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return SampleRun{}, ErrNotFound
	}
	if err != nil {
		return SampleRun{}, fmt.Errorf("get sample run: %w", err)
	}

	cases := []SampleCaseResult{}
	if len(row.ResultsJson) > 0 {
		if err := json.Unmarshal(row.ResultsJson, &cases); err != nil {
			return SampleRun{}, fmt.Errorf("decode sample run cases: %w", err)
		}
	}

	run := SampleRun{
		ID:         row.ID,
		ProblemID:  row.ProblemID,
		Language:   row.Language,
		Status:     row.Status,
		Verdict:    row.Verdict,
		CompileLog: row.CompileLog,
		Cases:      cases,
		CreatedAt:  row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		run.FinishedAt = &finished
	}
	return run, nil
}

// CountByStatus returns submission counts grouped by status for metrics.
func (p *Postgres) CountByStatus(ctx context.Context) (map[string]int64, error) {
	rows, err := p.q.CountSubmissionsByStatus(ctx)
	if err != nil {
		return nil, fmt.Errorf("count submissions by status: %w", err)
	}
	counts := make(map[string]int64, len(rows))
	for _, row := range rows {
		counts[row.Status] = row.Count
	}
	return counts, nil
}

func dbUserToUser(row sqldb.User) User {
	user := User{
		ID:           row.ID,
		Username:     row.Username,
		DisplayName:  row.DisplayName,
		Bio:          row.Bio,
		AvatarID:     row.AvatarID,
		PasswordHash: row.PasswordHash,
		Status:       row.Status,
		IsLegacyAnon: row.IsLegacyAnon,
		CreatedAt:    row.CreatedAt.Time,
		UpdatedAt:    row.UpdatedAt.Time,
	}
	if row.Email != nil {
		user.Email = row.Email
	}
	if row.InviteCodeID.Valid {
		id := uuid.UUID(row.InviteCodeID.Bytes)
		user.InviteCodeID = &id
	}
	return user
}

func (p *Postgres) attachUserRoles(ctx context.Context, user *User) error {
	roles, err := p.q.ListUserRoles(ctx, user.ID)
	if err != nil {
		return fmt.Errorf("list user roles: %w", err)
	}
	user.Roles = roles
	return nil
}

func (p *Postgres) GetUserByUsername(ctx context.Context, username string) (User, error) {
	row, err := p.q.GetUserByUsername(ctx, username)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("get user by username: %w", err)
	}
	user := dbUserToUser(row)
	if err := p.attachUserRoles(ctx, &user); err != nil {
		return User{}, err
	}
	return user, nil
}

func (p *Postgres) GetUserByID(ctx context.Context, id uuid.UUID) (User, error) {
	row, err := p.q.GetUserByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("get user by id: %w", err)
	}
	user := dbUserToUser(row)
	if err := p.attachUserRoles(ctx, &user); err != nil {
		return User{}, err
	}
	return user, nil
}

func (p *Postgres) GetUserByEmail(ctx context.Context, email string) (User, error) {
	row, err := p.q.GetUserByEmail(ctx, email)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("get user by email: %w", err)
	}
	user := dbUserToUser(row)
	if err := p.attachUserRoles(ctx, &user); err != nil {
		return User{}, err
	}
	return user, nil
}

func (p *Postgres) UpdateUserPassword(ctx context.Context, id uuid.UUID, passwordHash string) error {
	rows, err := p.q.UpdateUserPassword(ctx, sqldb.UpdateUserPasswordParams{
		ID:           id,
		PasswordHash: passwordHash,
	})
	if err != nil {
		return fmt.Errorf("update user password: %w", err)
	}
	if rows == 0 {
		return ErrNotFound
	}
	return nil
}

func (p *Postgres) UpdateUserStatus(ctx context.Context, id uuid.UUID, status string) error {
	rows, err := p.q.UpdateUserStatus(ctx, sqldb.UpdateUserStatusParams{
		ID:     id,
		Status: status,
	})
	if err != nil {
		return fmt.Errorf("update user status: %w", err)
	}
	if rows == 0 {
		return ErrNotFound
	}
	return nil
}

func (p *Postgres) ListUsers(ctx context.Context, page, pageSize int) ([]User, int, error) {
	total, err := p.q.CountUsers(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("count users: %w", err)
	}
	rows, err := p.q.ListUsers(ctx, sqldb.ListUsersParams{
		PageOffset: int32((page - 1) * pageSize),
		PageSize:   int32(pageSize),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list users: %w", err)
	}
	users := make([]User, 0, len(rows))
	for _, row := range rows {
		user := dbUserToUser(row)
		if err := p.attachUserRoles(ctx, &user); err != nil {
			return nil, 0, err
		}
		users = append(users, user)
	}
	return users, int(total), nil
}

func (p *Postgres) CreateSession(ctx context.Context, params CreateSessionParams) (Session, error) {
	row, err := p.q.CreateSession(ctx, sqldb.CreateSessionParams{
		UserID:    params.UserID,
		TokenHash: params.TokenHash,
		UserAgent: params.UserAgent,
		IpPrefix:  params.IPPrefix,
		ExpiresAt: pgtype.Timestamptz{Time: params.ExpiresAt, Valid: true},
	})
	if err != nil {
		return Session{}, fmt.Errorf("create session: %w", err)
	}
	return dbSessionToSession(row), nil
}

func dbSessionToSession(row sqldb.UserSession) Session {
	s := Session{
		ID:        row.ID,
		UserID:    row.UserID,
		TokenHash: row.TokenHash,
		UserAgent: row.UserAgent,
		IPPrefix:  row.IpPrefix,
		ExpiresAt: row.ExpiresAt.Time,
		CreatedAt: row.CreatedAt.Time,
	}
	if row.RevokedAt.Valid {
		s.RevokedAt = &row.RevokedAt.Time
	}
	return s
}

func (p *Postgres) GetSessionByTokenHash(ctx context.Context, tokenHash string) (Session, error) {
	row, err := p.q.GetSessionByTokenHash(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrNotFound
	}
	if err != nil {
		return Session{}, fmt.Errorf("get session by token hash: %w", err)
	}
	return dbSessionToSession(row), nil
}

func (p *Postgres) RevokeSession(ctx context.Context, id uuid.UUID) error {
	_, err := p.q.RevokeSession(ctx, id)
	if err != nil {
		return fmt.Errorf("revoke session: %w", err)
	}
	return nil
}

func (p *Postgres) ExtendSession(ctx context.Context, id uuid.UUID, expiresAt time.Time) error {
	if _, err := p.q.ExtendSession(ctx, sqldb.ExtendSessionParams{
		ID:        id,
		ExpiresAt: pgtype.Timestamptz{Time: expiresAt, Valid: true},
	}); err != nil {
		return fmt.Errorf("extend session: %w", err)
	}
	return nil
}

func (p *Postgres) RevokeOtherSessions(ctx context.Context, userID, currentSessionID uuid.UUID) error {
	_, err := p.q.RevokeOtherSessions(ctx, sqldb.RevokeOtherSessionsParams{
		UserID:           userID,
		CurrentSessionID: currentSessionID,
	})
	if err != nil {
		return fmt.Errorf("revoke other sessions: %w", err)
	}
	return nil
}

func (p *Postgres) RevokeAllUserSessions(ctx context.Context, userID uuid.UUID) error {
	_, err := p.q.RevokeAllUserSessions(ctx, userID)
	if err != nil {
		return fmt.Errorf("revoke all user sessions: %w", err)
	}
	return nil
}

func dbInvitationToInvitation(row sqldb.InvitationCode) InvitationCode {
	inv := InvitationCode{
		ID:        row.ID,
		Code:      row.Code,
		Note:      row.Note,
		MaxUses:   row.MaxUses,
		UsedCount: row.UsedCount,
		CreatedAt: row.CreatedAt.Time,
	}
	if row.ExpiresAt.Valid {
		inv.ExpiresAt = &row.ExpiresAt.Time
	}
	if row.DisabledAt.Valid {
		inv.DisabledAt = &row.DisabledAt.Time
	}
	if row.CreatedBy.Valid {
		id := uuid.UUID(row.CreatedBy.Bytes)
		inv.CreatedBy = &id
	}
	return inv
}

func (p *Postgres) GetInvitationByCode(ctx context.Context, code string) (InvitationCode, error) {
	row, err := p.q.GetInvitationByCode(ctx, code)
	if errors.Is(err, pgx.ErrNoRows) {
		return InvitationCode{}, ErrNotFound
	}
	if err != nil {
		return InvitationCode{}, fmt.Errorf("get invitation by code: %w", err)
	}
	return dbInvitationToInvitation(row), nil
}

func (p *Postgres) GetInvitationByID(ctx context.Context, id uuid.UUID) (InvitationCode, error) {
	row, err := p.q.GetInvitationByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return InvitationCode{}, ErrNotFound
	}
	if err != nil {
		return InvitationCode{}, fmt.Errorf("get invitation by id: %w", err)
	}
	return dbInvitationToInvitation(row), nil
}

func (p *Postgres) CreateInvitation(ctx context.Context, params CreateInvitationParams) (InvitationCode, error) {
	row, err := p.q.CreateInvitation(ctx, sqldb.CreateInvitationParams{
		Code:      params.Code,
		Note:      params.Note,
		MaxUses:   params.MaxUses,
		ExpiresAt: timeToPgtype(params.ExpiresAt),
		CreatedBy: uuidToPgtype(params.CreatedBy),
	})
	if err != nil {
		return InvitationCode{}, fmt.Errorf("create invitation: %w", err)
	}
	return dbInvitationToInvitation(row), nil
}

func (p *Postgres) UpdateInvitation(ctx context.Context, params UpdateInvitationParams) (InvitationCode, error) {
	row, err := p.q.UpdateInvitation(ctx, sqldb.UpdateInvitationParams{
		ID:         params.ID,
		Note:       params.Note,
		MaxUses:    params.MaxUses,
		ExpiresAt:  timeToPgtype(params.ExpiresAt),
		DisabledAt: timeToPgtype(params.DisabledAt),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return InvitationCode{}, ErrNotFound
	}
	if err != nil {
		return InvitationCode{}, fmt.Errorf("update invitation: %w", err)
	}
	return dbInvitationToInvitation(row), nil
}

func (p *Postgres) ListInvitations(ctx context.Context, page, pageSize int) ([]InvitationCode, int, error) {
	total, err := p.q.CountInvitations(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("count invitations: %w", err)
	}
	rows, err := p.q.ListInvitations(ctx, sqldb.ListInvitationsParams{
		PageOffset: int32((page - 1) * pageSize),
		PageSize:   int32(pageSize),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list invitations: %w", err)
	}
	items := make([]InvitationCode, 0, len(rows))
	for _, row := range rows {
		items = append(items, dbInvitationToInvitation(row))
	}
	return items, int(total), nil
}

func (p *Postgres) CreateAuditLog(ctx context.Context, params CreateAuditLogParams) error {
	metadata := map[string]any{}
	if params.Metadata != nil {
		metadata = params.Metadata
	}
	metadataBytes, err := json.Marshal(metadata)
	if err != nil {
		return fmt.Errorf("marshal audit metadata: %w", err)
	}
	_, err = p.q.CreateAuditLog(ctx, sqldb.CreateAuditLogParams{
		ActorUserID: uuidToPgtype(params.ActorUserID),
		Action:      params.Action,
		TargetType:  params.TargetType,
		TargetID:    params.TargetID,
		RequestID:   params.RequestID,
		Metadata:    metadataBytes,
	})
	if err != nil {
		return fmt.Errorf("create audit log: %w", err)
	}
	return nil
}

func (p *Postgres) GetUserProfileStats(ctx context.Context, userID uuid.UUID, judgeMode string) (UserProfileStats, error) {
	row, err := p.q.GetUserProfileStats(ctx, sqldb.GetUserProfileStatsParams{
		UserID:    userID,
		JudgeMode: judgeMode,
	})
	if err != nil {
		return UserProfileStats{}, fmt.Errorf("get user profile stats: %w", err)
	}
	return UserProfileStats{
		TotalSubmissions:    int(row.TotalSubmissions),
		AcceptedSubmissions: int(row.AcceptedSubmissions),
		SolvedProblems:      int(row.SolvedProblems),
		AttemptedProblems:   int(row.AttemptedProblems),
		SolvedEasy:          int(row.SolvedEasy),
		SolvedMedium:        int(row.SolvedMedium),
		SolvedHard:          int(row.SolvedHard),
	}, nil
}

func (p *Postgres) ListUserLanguageStats(ctx context.Context, userID uuid.UUID) ([]UserLanguageStat, error) {
	rows, err := p.q.ListUserLanguageStats(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("list user language stats: %w", err)
	}
	stats := make([]UserLanguageStat, 0, len(rows))
	for _, row := range rows {
		stats = append(stats, UserLanguageStat{Language: row.Language, Count: int(row.Count)})
	}
	return stats, nil
}

func (p *Postgres) ListUserHeatmap(ctx context.Context, userID uuid.UUID) ([]UserHeatmapPoint, error) {
	rows, err := p.q.ListUserHeatmap(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("list user heatmap: %w", err)
	}
	points := make([]UserHeatmapPoint, 0, len(rows))
	for _, row := range rows {
		points = append(points, UserHeatmapPoint{
			Date:  row.Date.Time.Format("2006-01-02"),
			Count: int(row.Count),
		})
	}
	return points, nil
}

func (p *Postgres) ListRecentSubmissionsForUser(ctx context.Context, userID uuid.UUID, limit int, judgeMode string) ([]SubmissionListItem, error) {
	rows, err := p.q.ListRecentSubmissionsForUser(ctx, sqldb.ListRecentSubmissionsForUserParams{
		UserID:    userID,
		JudgeMode: judgeMode,
		RowLimit:  int32(limit),
	})
	if err != nil {
		return nil, fmt.Errorf("list recent submissions for user: %w", err)
	}
	items := make([]SubmissionListItem, 0, len(rows))
	for _, row := range rows {
		item := SubmissionListItem{
			ID:           row.ID,
			Username:     row.Username,
			ProblemID:    row.ProblemID,
			ProblemCode:  row.ProblemCode,
			ProblemSlug:  row.ProblemSlug,
			ProblemTitle: row.ProblemTitle,
			Language:     row.Language,
			Status:       row.Status,
			Verdict:      row.Verdict,
			JudgeMode:    row.JudgeMode,
			PassedCount:  row.PassedCount,
			Score:        row.Score,
			TotalCount:   row.TotalCount,
			CurrentCase:  row.CurrentCase,
			TimeMs:       row.TimeMs,
			MemoryKb:     row.MemoryKb,
			CreatedAt:    row.CreatedAt.Time,
		}
		if row.FinishedAt.Valid {
			finished := row.FinishedAt.Time
			item.FinishedAt = &finished
		}
		items = append(items, item)
	}
	return items, nil
}

func (p *Postgres) ListSubmissionsForUser(ctx context.Context, params ListSubmissionsForUserParams) (ListSubmissionsResult, error) {
	problemQuery := strings.TrimSpace(params.ProblemQuery)
	total, err := p.q.CountSubmissionsForUser(ctx, sqldb.CountSubmissionsForUserParams{
		UserID:       params.UserID,
		Username:     params.Username,
		ProblemSlug:  params.ProblemSlug,
		ProblemQuery: problemQuery,
		Verdict:      params.Verdict,
		Language:     params.Language,
	})
	if err != nil {
		return ListSubmissionsResult{}, fmt.Errorf("count submissions for user: %w", err)
	}
	rows, err := p.q.ListSubmissionsForUser(ctx, sqldb.ListSubmissionsForUserParams{
		UserID:       params.UserID,
		Username:     params.Username,
		ProblemSlug:  params.ProblemSlug,
		ProblemQuery: problemQuery,
		Verdict:      params.Verdict,
		Language:     params.Language,
		PageOffset:   int32((params.Page - 1) * params.PageSize),
		PageSize:     int32(params.PageSize),
	})
	if err != nil {
		return ListSubmissionsResult{}, fmt.Errorf("list submissions for user: %w", err)
	}
	items := make([]SubmissionListItem, 0, len(rows))
	for _, row := range rows {
		item := SubmissionListItem{
			ID:           row.ID,
			Username:     row.Username,
			ProblemID:    row.ProblemID,
			ProblemCode:  row.ProblemCode,
			ProblemSlug:  row.ProblemSlug,
			ProblemTitle: row.ProblemTitle,
			Language:     row.Language,
			Status:       row.Status,
			Verdict:      row.Verdict,
			JudgeMode:    row.JudgeMode,
			PassedCount:  row.PassedCount,
			Score:        row.Score,
			TotalCount:   row.TotalCount,
			CurrentCase:  row.CurrentCase,
			TimeMs:       row.TimeMs,
			MemoryKb:     row.MemoryKb,
			CreatedAt:    row.CreatedAt.Time,
		}
		if row.FinishedAt.Valid {
			finished := row.FinishedAt.Time
			item.FinishedAt = &finished
		}
		items = append(items, item)
	}
	return ListSubmissionsResult{Items: items, Total: int(total)}, nil
}

func (p *Postgres) ListAllSubmissions(ctx context.Context, params ListSubmissionsParams) (ListSubmissionsResult, error) {
	problemQuery := strings.TrimSpace(params.ProblemQuery)
	total, err := p.q.CountAllSubmissions(ctx, sqldb.CountAllSubmissionsParams{
		Username:     params.Username,
		ProblemSlug:  params.ProblemSlug,
		ProblemQuery: problemQuery,
		Verdict:      params.Verdict,
		Language:     params.Language,
	})
	if err != nil {
		return ListSubmissionsResult{}, fmt.Errorf("count all submissions: %w", err)
	}
	rows, err := p.q.ListAllSubmissions(ctx, sqldb.ListAllSubmissionsParams{
		Username:     params.Username,
		ProblemSlug:  params.ProblemSlug,
		ProblemQuery: problemQuery,
		Verdict:      params.Verdict,
		Language:     params.Language,
		PageOffset:   int32((params.Page - 1) * params.PageSize),
		PageSize:     int32(params.PageSize),
	})
	if err != nil {
		return ListSubmissionsResult{}, fmt.Errorf("list all submissions: %w", err)
	}
	items := make([]SubmissionListItem, 0, len(rows))
	for _, row := range rows {
		item := SubmissionListItem{
			ID:           row.ID,
			Username:     row.Username,
			ProblemID:    row.ProblemID,
			ProblemCode:  row.ProblemCode,
			ProblemSlug:  row.ProblemSlug,
			ProblemTitle: row.ProblemTitle,
			Language:     row.Language,
			Status:       row.Status,
			Verdict:      row.Verdict,
			JudgeMode:    row.JudgeMode,
			PassedCount:  row.PassedCount,
			Score:        row.Score,
			TotalCount:   row.TotalCount,
			CurrentCase:  row.CurrentCase,
			TimeMs:       row.TimeMs,
			MemoryKb:     row.MemoryKb,
			CreatedAt:    row.CreatedAt.Time,
		}
		if row.FinishedAt.Valid {
			finished := row.FinishedAt.Time
			item.FinishedAt = &finished
		}
		items = append(items, item)
	}
	return ListSubmissionsResult{Items: items, Total: int(total)}, nil
}

func (p *Postgres) fetchSubmissionTestResults(ctx context.Context, id uuid.UUID) ([]SubmissionTestResult, error) {
	resultRows, err := p.q.ListSubmissionTestResults(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("list submission test results: %w", err)
	}
	testResults := make([]SubmissionTestResult, 0, len(resultRows))
	for _, item := range resultRows {
		testResults = append(testResults, SubmissionTestResult{
			Ordinal:  item.Ordinal,
			IsSample: item.IsSample,
			Verdict:  item.Verdict,
			TimeMs:   item.TimeMs,
			MemoryKb: item.MemoryKb,
		})
	}
	return testResults, nil
}

func (p *Postgres) GetSubmissionForUser(ctx context.Context, id, userID uuid.UUID) (Submission, error) {
	row, err := p.q.GetSubmissionForUser(ctx, sqldb.GetSubmissionForUserParams{
		ID:     id,
		UserID: userID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Submission{}, ErrNotFound
	}
	if err != nil {
		return Submission{}, fmt.Errorf("get submission for user: %w", err)
	}
	testResults, err := p.fetchSubmissionTestResults(ctx, id)
	if err != nil {
		return Submission{}, err
	}
	submission := Submission{
		ID:              row.ID,
		Username:        row.Username,
		ProblemID:       row.ProblemID,
		ProblemCode:     row.ProblemCode,
		ProblemSlug:     row.ProblemSlug,
		ProblemTitle:    row.ProblemTitle,
		Language:        row.Language,
		SourceCode:      row.SourceCode,
		Status:          row.Status,
		Verdict:         row.Verdict,
		JudgeMode:       row.JudgeMode,
		PassedCount:     row.PassedCount,
		Score:           row.Score,
		TotalCount:      row.TotalCount,
		CurrentCase:     row.CurrentCase,
		TimeMs:          row.TimeMs,
		MemoryKb:        row.MemoryKb,
		CompileLog:      row.CompileLog,
		JudgeEnvVersion: row.JudgeEnvVersion,
		TestResults:     testResults,
		CreatedAt:       row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		submission.FinishedAt = &finished
	}
	return submission, nil
}

func (p *Postgres) GetSubmissionByID(ctx context.Context, id uuid.UUID) (Submission, error) {
	row, err := p.q.GetSubmissionByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Submission{}, ErrNotFound
	}
	if err != nil {
		return Submission{}, fmt.Errorf("get submission by id: %w", err)
	}
	testResults, err := p.fetchSubmissionTestResults(ctx, id)
	if err != nil {
		return Submission{}, err
	}
	submission := Submission{
		ID:              row.ID,
		Username:        row.Username,
		ProblemID:       row.ProblemID,
		ProblemCode:     row.ProblemCode,
		ProblemSlug:     row.ProblemSlug,
		ProblemTitle:    row.ProblemTitle,
		Language:        row.Language,
		SourceCode:      row.SourceCode,
		Status:          row.Status,
		Verdict:         row.Verdict,
		JudgeMode:       row.JudgeMode,
		PassedCount:     row.PassedCount,
		Score:           row.Score,
		TotalCount:      row.TotalCount,
		CurrentCase:     row.CurrentCase,
		TimeMs:          row.TimeMs,
		MemoryKb:        row.MemoryKb,
		CompileLog:      row.CompileLog,
		JudgeEnvVersion: row.JudgeEnvVersion,
		TestResults:     testResults,
		CreatedAt:       row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		submission.FinishedAt = &finished
	}
	return submission, nil
}

func (p *Postgres) GetSampleRunForUser(ctx context.Context, id, userID uuid.UUID) (SampleRun, error) {
	row, err := p.q.GetSampleRunForUser(ctx, sqldb.GetSampleRunForUserParams{
		ID:     id,
		UserID: userID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return SampleRun{}, ErrNotFound
	}
	if err != nil {
		return SampleRun{}, fmt.Errorf("get sample run for user: %w", err)
	}
	cases := []SampleCaseResult{}
	if len(row.ResultsJson) > 0 {
		if err := json.Unmarshal(row.ResultsJson, &cases); err != nil {
			return SampleRun{}, fmt.Errorf("decode sample run cases: %w", err)
		}
	}
	run := SampleRun{
		ID:         row.ID,
		ProblemID:  row.ProblemID,
		Language:   row.Language,
		Status:     row.Status,
		Verdict:    row.Verdict,
		CompileLog: row.CompileLog,
		Cases:      cases,
		CreatedAt:  row.CreatedAt.Time,
	}
	if row.FinishedAt.Valid {
		finished := row.FinishedAt.Time
		run.FinishedAt = &finished
	}
	return run, nil
}

func (p *Postgres) CreateSubmissionForUser(ctx context.Context, params CreateSubmissionForUserParams) (Submission, error) {
	var created Submission
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		if params.MaxInFlight > 0 || params.DailyQuota > 0 {
			if err := q.AcquireUserSubmitQuotaLock(ctx, params.UserID.String()); err != nil {
				return fmt.Errorf("acquire submit quota lock: %w", err)
			}
			if params.DailyQuota > 0 {
				dayStartUTC := p.currentTime().UTC().Truncate(24 * time.Hour)
				dailyCount, err := q.CountUserDailySubmissions(ctx, sqldb.CountUserDailySubmissionsParams{
					UserID: params.UserID,
					Since:  pgtype.Timestamptz{Time: dayStartUTC, Valid: true},
				})
				if err != nil {
					return fmt.Errorf("count daily submissions: %w", err)
				}
				if int(dailyCount) >= params.DailyQuota {
					return ErrDailyQuotaExceeded
				}
			}
			if params.MaxInFlight > 0 {
				inFlight, err := q.CountUserInFlightSubmissions(ctx, params.UserID)
				if err != nil {
					return fmt.Errorf("count in-flight submissions: %w", err)
				}
				if int(inFlight) >= params.MaxInFlight {
					return ErrInFlightLimitExceeded
				}
			}
		}

		row, err := q.CreateSubmissionForUser(ctx, sqldb.CreateSubmissionForUserParams{
			ProblemID:  params.ProblemID,
			Language:   params.Language,
			JudgeMode:  params.JudgeMode,
			SourceCode: params.SourceCode,
			UserID:     params.UserID,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("create submission for user: %w", err)
		}
		if err := p.enqueueJudgeTx(ctx, q, row.ID, "realtime"); err != nil {
			return err
		}
		created = Submission{
			ID:         row.ID,
			Username:   row.Username,
			ProblemID:  params.ProblemID,
			Language:   params.Language,
			SourceCode: params.SourceCode,
			Status:     row.Status,
			TotalCount: row.TotalCount,
			CreatedAt:  row.CreatedAt.Time,
		}
		return nil
	})
	if err != nil {
		return Submission{}, err
	}
	p.notifyOutbox()
	return created, nil
}

func (p *Postgres) CreateSampleRunForUser(ctx context.Context, params CreateSampleRunForUserParams) (SampleRun, error) {
	row, err := p.q.CreateSampleRunForUser(ctx, sqldb.CreateSampleRunForUserParams{
		ProblemID:   params.ProblemID,
		UserID:      params.UserID,
		Language:    params.Language,
		SourceCode:  params.SourceCode,
		CustomInput: params.CustomInput,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return SampleRun{}, ErrNotFound
	}
	if err != nil {
		return SampleRun{}, fmt.Errorf("create sample run for user: %w", err)
	}
	return SampleRun{
		ID:        row.ID,
		ProblemID: params.ProblemID,
		Language:  params.Language,
		Status:    row.Status,
		Cases:     []SampleCaseResult{},
		CreatedAt: row.CreatedAt.Time,
	}, nil
}

func stringPtrValue(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func uuidToPgtype(id *uuid.UUID) pgtype.UUID {
	if id == nil {
		return pgtype.UUID{}
	}
	return pgtype.UUID{Bytes: *id, Valid: true}
}

func timeToPgtype(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}
