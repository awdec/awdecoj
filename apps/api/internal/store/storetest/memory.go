// Package storetest provides an in-memory store.Store for auth, session,
// invitation and admin tests. It mirrors the transactional semantics of the
// PostgreSQL implementation (a failed registration consumes no invitation, a
// rejected admin change leaves no partial state) without needing a database.
package storetest

import (
	"context"
	"io"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/testset"
)

// Memory implements the user/session/invitation/audit subset of store.Store.
// Problem and submission methods are inherited from the embedded nil
// interface and panic if called, which keeps accidental use loud.
type Memory struct {
	store.Store

	mu            sync.Mutex
	users         map[uuid.UUID]store.User
	sessions      map[uuid.UUID]store.Session
	invitations   map[uuid.UUID]store.InvitationCode
	problems      map[int64]*memProblem
	nextProblemID int64
	tags          map[string]store.AdminTag
	verifications map[uuid.UUID]store.SolutionVerification
	audits        []store.CreateAuditLogParams
	checkIns      map[uuid.UUID][]store.DailyCheckInRecord
	now           func() time.Time

	// RegisterErr, when set, is returned by RegisterUser after validation and
	// before any mutation, simulating a database failure mid-transaction.
	RegisterErr error
}

func NewMemory() *Memory {
	return &Memory{
		users:         map[uuid.UUID]store.User{},
		sessions:      map[uuid.UUID]store.Session{},
		invitations:   map[uuid.UUID]store.InvitationCode{},
		problems:      map[int64]*memProblem{},
		nextProblemID: 1,
		tags:          map[string]store.AdminTag{},
		verifications: map[uuid.UUID]store.SolutionVerification{},
		checkIns:      map[uuid.UUID][]store.DailyCheckInRecord{},
		now:           time.Now,
	}
}

func cloneUser(u store.User) store.User {
	u.Roles = slices.Clone(u.Roles)
	if u.Email != nil {
		email := *u.Email
		u.Email = &email
	}
	return u
}

// AddUser inserts a user directly, bypassing invitations.
func (m *Memory) AddUser(username, passwordHash, status string, roles ...string) store.User {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	u := store.User{
		ID:           uuid.New(),
		Username:     username,
		DisplayName:  username,
		PasswordHash: passwordHash,
		Status:       status,
		Roles:        slices.Clone(roles),
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	m.users[u.ID] = u
	return cloneUser(u)
}

// AddInvitation inserts an invitation code directly.
func (m *Memory) AddInvitation(code string, maxUses int32, expiresAt, disabledAt *time.Time) store.InvitationCode {
	m.mu.Lock()
	defer m.mu.Unlock()
	inv := store.InvitationCode{
		ID:         uuid.New(),
		Code:       code,
		MaxUses:    maxUses,
		ExpiresAt:  expiresAt,
		DisabledAt: disabledAt,
		CreatedAt:  m.now(),
	}
	m.invitations[inv.ID] = inv
	return inv
}

// Invitation returns the current state of an invitation.
func (m *Memory) Invitation(id uuid.UUID) store.InvitationCode {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.invitations[id]
}

// User returns the current state of a user.
func (m *Memory) User(id uuid.UUID) store.User {
	m.mu.Lock()
	defer m.mu.Unlock()
	return cloneUser(m.users[id])
}

// ActiveSessionCount counts unrevoked, unexpired sessions for a user.
func (m *Memory) ActiveSessionCount(userID uuid.UUID) int {
	m.mu.Lock()
	defer m.mu.Unlock()
	n := 0
	for _, s := range m.sessions {
		if s.UserID == userID && s.RevokedAt == nil && s.ExpiresAt.After(m.now()) {
			n++
		}
	}
	return n
}

// AuditActions lists recorded audit actions in insertion order.
func (m *Memory) AuditActions() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	actions := make([]string, 0, len(m.audits))
	for _, a := range m.audits {
		actions = append(actions, a.Action)
	}
	return actions
}

func (m *Memory) Ping(context.Context) error { return nil }

func (m *Memory) GetUserByUsername(_ context.Context, username string) (store.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, u := range m.users {
		if u.Username == username {
			return cloneUser(u), nil
		}
	}
	return store.User{}, store.ErrNotFound
}

func (m *Memory) GetUserByID(_ context.Context, id uuid.UUID) (store.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u, ok := m.users[id]
	if !ok {
		return store.User{}, store.ErrNotFound
	}
	return cloneUser(u), nil
}

func (m *Memory) GetUserByEmail(_ context.Context, email string) (store.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if u, ok := m.findByEmailLocked(email); ok {
		return cloneUser(u), nil
	}
	return store.User{}, store.ErrNotFound
}

func (m *Memory) findByEmailLocked(email string) (store.User, bool) {
	for _, u := range m.users {
		if u.Email != nil && strings.EqualFold(*u.Email, email) {
			return u, true
		}
	}
	return store.User{}, false
}

func (m *Memory) invitationUsableLocked(inv store.InvitationCode) bool {
	if inv.DisabledAt != nil {
		return false
	}
	if inv.ExpiresAt != nil && !inv.ExpiresAt.After(m.now()) {
		return false
	}
	return inv.MaxUses == 0 || inv.UsedCount < inv.MaxUses
}

func (m *Memory) RegisterUser(_ context.Context, params store.RegisterUserParams) (store.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	var invite store.InvitationCode
	found := false
	for _, inv := range m.invitations {
		if inv.Code == params.InviteCode && m.invitationUsableLocked(inv) {
			invite, found = inv, true
			break
		}
	}
	if !found {
		return store.User{}, store.ErrInvitationUnavailable
	}
	for _, u := range m.users {
		if u.Username == params.Username {
			return store.User{}, store.ErrUsernameTaken
		}
	}
	if params.Email != nil {
		if _, ok := m.findByEmailLocked(*params.Email); ok {
			return store.User{}, store.ErrEmailTaken
		}
	}
	if m.RegisterErr != nil {
		return store.User{}, m.RegisterErr
	}

	invite.UsedCount++
	m.invitations[invite.ID] = invite

	now := m.now()
	inviteID := invite.ID
	u := store.User{
		ID:           uuid.New(),
		Username:     params.Username,
		Email:        params.Email,
		DisplayName:  params.DisplayName,
		PasswordHash: params.PasswordHash,
		Status:       "ACTIVE",
		InviteCodeID: &inviteID,
		Roles:        []string{"user"},
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	m.users[u.ID] = u
	return cloneUser(u), nil
}

func (m *Memory) UpdateUserProfile(_ context.Context, params store.UpdateUserProfileParams) (store.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u, ok := m.users[params.ID]
	if !ok {
		return store.User{}, store.ErrNotFound
	}
	if params.Email != nil {
		if other, exists := m.findByEmailLocked(*params.Email); exists && other.ID != u.ID {
			return store.User{}, store.ErrEmailTaken
		}
	}
	u.DisplayName = params.DisplayName
	u.Email = params.Email
	u.Bio = params.Bio
	if params.AvatarID != nil {
		u.AvatarID = *params.AvatarID
	}
	u.UpdatedAt = m.now()
	if params.PasswordHash != nil {
		u.PasswordHash = *params.PasswordHash
		now := m.now()
		for id, s := range m.sessions {
			if s.UserID != u.ID || s.RevokedAt != nil {
				continue
			}
			if params.KeepSessionID != nil && id == *params.KeepSessionID {
				continue
			}
			s.RevokedAt = &now
			m.sessions[id] = s
		}
	}
	m.users[u.ID] = u
	return cloneUser(u), nil
}

func (m *Memory) countActiveAdminsLocked(users map[uuid.UUID]store.User) int {
	n := 0
	for _, u := range users {
		if u.Status == "ACTIVE" && slices.Contains(u.Roles, "admin") {
			n++
		}
	}
	return n
}

func (m *Memory) AdminUpdateUser(_ context.Context, params store.AdminUpdateUserParams) (store.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u, ok := m.users[params.ID]
	if !ok {
		return store.User{}, store.ErrNotFound
	}
	if params.Status != nil {
		u.Status = *params.Status
	}
	if params.Roles != nil {
		u.Roles = slices.Clone(*params.Roles)
	}

	// Validate against a staged copy so a rejected change mutates nothing.
	staged := make(map[uuid.UUID]store.User, len(m.users))
	for id, existing := range m.users {
		staged[id] = existing
	}
	staged[u.ID] = u
	if m.countActiveAdminsLocked(staged) < 1 {
		return store.User{}, store.ErrLastAdmin
	}

	m.users[u.ID] = u
	if u.Status == "DISABLED" {
		now := m.now()
		for id, s := range m.sessions {
			if s.UserID == u.ID && s.RevokedAt == nil {
				s.RevokedAt = &now
				m.sessions[id] = s
			}
		}
	}
	return cloneUser(u), nil
}

func (m *Memory) ListUsers(_ context.Context, page, pageSize int) ([]store.User, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	all := make([]store.User, 0, len(m.users))
	for _, u := range m.users {
		all = append(all, cloneUser(u))
	}
	sort.Slice(all, func(i, j int) bool { return all[i].CreatedAt.After(all[j].CreatedAt) })
	return paginate(all, page, pageSize), len(all), nil
}

func paginate[T any](items []T, page, pageSize int) []T {
	start := (page - 1) * pageSize
	if start >= len(items) {
		return []T{}
	}
	end := min(start+pageSize, len(items))
	return items[start:end]
}

func (m *Memory) CreateSession(_ context.Context, params store.CreateSessionParams) (store.Session, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := store.Session{
		ID:        uuid.New(),
		UserID:    params.UserID,
		TokenHash: params.TokenHash,
		UserAgent: params.UserAgent,
		IPPrefix:  params.IPPrefix,
		ExpiresAt: params.ExpiresAt,
		CreatedAt: m.now(),
	}
	m.sessions[s.ID] = s
	return s, nil
}

func (m *Memory) GetSessionByTokenHash(_ context.Context, tokenHash string) (store.Session, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, s := range m.sessions {
		if s.TokenHash == tokenHash && s.RevokedAt == nil && s.ExpiresAt.After(m.now()) {
			return s, nil
		}
	}
	return store.Session{}, store.ErrNotFound
}

func (m *Memory) RevokeSession(_ context.Context, id uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s, ok := m.sessions[id]; ok && s.RevokedAt == nil {
		now := m.now()
		s.RevokedAt = &now
		m.sessions[id] = s
	}
	return nil
}

func (m *Memory) ExtendSession(_ context.Context, id uuid.UUID, expiresAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s, ok := m.sessions[id]; ok && s.RevokedAt == nil && s.ExpiresAt.Before(expiresAt) {
		s.ExpiresAt = expiresAt
		m.sessions[id] = s
	}
	return nil
}

// SetSessionExpiry shifts a stored session expiry for renewal tests.
func (m *Memory) SetSessionExpiry(id uuid.UUID, expiresAt time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s, ok := m.sessions[id]; ok {
		s.ExpiresAt = expiresAt
		m.sessions[id] = s
	}
}

func (m *Memory) RevokeOtherSessions(_ context.Context, userID, currentSessionID uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	for id, s := range m.sessions {
		if s.UserID == userID && id != currentSessionID && s.RevokedAt == nil {
			s.RevokedAt = &now
			m.sessions[id] = s
		}
	}
	return nil
}

func (m *Memory) GetInvitationByCode(_ context.Context, code string) (store.InvitationCode, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, inv := range m.invitations {
		if inv.Code == code {
			return inv, nil
		}
	}
	return store.InvitationCode{}, store.ErrNotFound
}

func (m *Memory) GetInvitationByID(_ context.Context, id uuid.UUID) (store.InvitationCode, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	inv, ok := m.invitations[id]
	if !ok {
		return store.InvitationCode{}, store.ErrNotFound
	}
	return inv, nil
}

func (m *Memory) CreateInvitation(_ context.Context, params store.CreateInvitationParams) (store.InvitationCode, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	inv := store.InvitationCode{
		ID:        uuid.New(),
		Code:      params.Code,
		Note:      params.Note,
		MaxUses:   params.MaxUses,
		ExpiresAt: params.ExpiresAt,
		CreatedBy: params.CreatedBy,
		CreatedAt: m.now(),
	}
	m.invitations[inv.ID] = inv
	return inv, nil
}

func (m *Memory) UpdateInvitation(_ context.Context, params store.UpdateInvitationParams) (store.InvitationCode, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	inv, ok := m.invitations[params.ID]
	if !ok {
		return store.InvitationCode{}, store.ErrNotFound
	}
	inv.Note = params.Note
	inv.MaxUses = params.MaxUses
	inv.ExpiresAt = params.ExpiresAt
	inv.DisabledAt = params.DisabledAt
	m.invitations[inv.ID] = inv
	return inv, nil
}

func (m *Memory) ListInvitations(_ context.Context, page, pageSize int) ([]store.InvitationCode, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	all := make([]store.InvitationCode, 0, len(m.invitations))
	for _, inv := range m.invitations {
		all = append(all, inv)
	}
	sort.Slice(all, func(i, j int) bool { return all[i].CreatedAt.After(all[j].CreatedAt) })
	return paginate(all, page, pageSize), len(all), nil
}

func (m *Memory) CreateAuditLog(_ context.Context, params store.CreateAuditLogParams) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.audits = append(m.audits, params)
	return nil
}

func (m *Memory) GetUserProfileStats(context.Context, uuid.UUID, string) (store.UserProfileStats, error) {
	return store.UserProfileStats{}, nil
}

func (m *Memory) ListUserLanguageStats(context.Context, uuid.UUID) ([]store.UserLanguageStat, error) {
	return []store.UserLanguageStat{}, nil
}

func (m *Memory) ListUserHeatmap(context.Context, uuid.UUID) ([]store.UserHeatmapPoint, error) {
	return []store.UserHeatmapPoint{}, nil
}

func (m *Memory) ListRecentSubmissionsForUser(context.Context, uuid.UUID, int, string) ([]store.SubmissionListItem, error) {
	return []store.SubmissionListItem{}, nil
}

func (m *Memory) ListAllSubmissions(context.Context, store.ListSubmissionsParams) (store.ListSubmissionsResult, error) {
	return store.ListSubmissionsResult{Items: []store.SubmissionListItem{}}, nil
}

func (m *Memory) GetSubmissionByID(context.Context, uuid.UUID) (store.Submission, error) {
	return store.Submission{}, store.ErrNotFound
}

type memProblem struct {
	detail      store.AdminProblemDetail
	sampleCases map[uuid.UUID][]store.Sample
}

func (m *Memory) ListProblems(_ context.Context, params store.ListProblemsParams) (store.ListProblemsResult, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := make([]store.ProblemSummary, 0)
	diffCounts := map[string]int{"easy": 0, "medium": 0, "hard": 0}
	tagCounts := map[string]int{}
	for _, p := range m.problems {
		if !p.detail.Published || p.detail.Visibility != "PUBLIC" {
			continue
		}
		diffCounts[p.detail.Difficulty]++
		for i, t := range p.detail.Tags {
			if !slices.Contains(p.detail.Tags[:i], t) {
				tagCounts[t]++
			}
		}
		if params.Difficulty != "" && p.detail.Difficulty != params.Difficulty {
			continue
		}
		if slices.ContainsFunc(params.Tags, func(tag string) bool { return !slices.Contains(p.detail.Tags, tag) }) {
			continue
		}
		if params.Query != "" {
			q := strings.ToLower(params.Query)
			if !strings.Contains(strings.ToLower(p.detail.Title), q) &&
				!strings.Contains(strings.ToLower(p.detail.Code), q) &&
				!strings.Contains(strings.ToLower(p.detail.Slug), q) {
				continue
			}
		}
		items = append(items, store.ProblemSummary{
			ID:            p.detail.ID,
			Code:          p.detail.Code,
			Slug:          p.detail.Slug,
			Title:         p.detail.Title,
			Difficulty:    p.detail.Difficulty,
			Tags:          slices.Clone(p.detail.Tags),
			TimeLimitMs:   p.detail.TimeLimitMs,
			MemoryLimitMb: p.detail.MemoryLimitMb,
			SampleCount:   int32(len(p.detail.Samples)),
			UserStatus:    store.UserStatusUntried,
		})
	}
	sort.Slice(items, func(i, j int) bool { return items[i].ID < items[j].ID })
	tags := make([]string, 0, len(tagCounts))
	for t := range tagCounts {
		tags = append(tags, t)
	}
	sort.Slice(tags, func(i, j int) bool {
		if tagCounts[tags[i]] == tagCounts[tags[j]] {
			return tags[i] < tags[j]
		}
		return tagCounts[tags[i]] > tagCounts[tags[j]]
	})
	return store.ListProblemsResult{
		Items:            paginate(items, params.Page, params.PageSize),
		Total:            len(items),
		Tags:             tags,
		TagCounts:        tagCounts,
		DifficultyCounts: diffCounts,
	}, nil
}

func (m *Memory) GetPublishedStatement(ctx context.Context, slug string) (string, error) {
	problem, err := m.GetProblem(ctx, slug)
	return problem.StatementMD, err
}

func (m *Memory) GetProblem(_ context.Context, slug string) (store.ProblemDetail, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, p := range m.problems {
		if p.detail.Slug == slug && p.detail.Published && p.detail.Visibility == "PUBLIC" {
			return store.ProblemDetail{
				ProblemSummary: store.ProblemSummary{
					ID:            p.detail.ID,
					Code:          p.detail.Code,
					Slug:          p.detail.Slug,
					Title:         p.detail.Title,
					Difficulty:    p.detail.Difficulty,
					Tags:          slices.Clone(p.detail.Tags),
					TimeLimitMs:   p.detail.TimeLimitMs,
					MemoryLimitMb: p.detail.MemoryLimitMb,
					SampleCount:   int32(len(p.detail.Samples)),
					UserStatus:    store.UserStatusUntried,
				},
				StatementMD: p.detail.StatementMD,
				Samples:     slices.Clone(p.detail.Samples),
			}, nil
		}
	}
	return store.ProblemDetail{}, store.ErrNotFound
}

func (m *Memory) GetProblemByID(_ context.Context, id int64) (store.ProblemSummary, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[id]
	if !ok || !p.detail.Published || p.detail.Visibility != "PUBLIC" {
		return store.ProblemSummary{}, store.ErrNotFound
	}
	return store.ProblemSummary{
		ID:    p.detail.ID,
		Code:  p.detail.Code,
		Slug:  p.detail.Slug,
		Title: p.detail.Title,
	}, nil
}

func (m *Memory) ListAdminProblems(_ context.Context, params store.ListAdminProblemsParams) (store.ListAdminProblemsResult, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := make([]store.AdminProblemListItem, 0, len(m.problems))
	for _, p := range m.problems {
		if params.Visibility != "" && p.detail.Visibility != params.Visibility {
			continue
		}
		if params.Query != "" {
			q := strings.ToLower(params.Query)
			if !strings.Contains(strings.ToLower(p.detail.Title), q) &&
				!strings.Contains(strings.ToLower(p.detail.Code), q) &&
				!strings.Contains(strings.ToLower(p.detail.Slug), q) {
				continue
			}
		}
		var verNum, tsVerNum, tsCaseCount int32
		if len(p.detail.Versions) > 0 {
			verNum = p.detail.Versions[0].VersionNum
		}
		for _, ts := range p.detail.TestSets {
			if p.detail.ActiveTestsetID != nil && ts.ID == *p.detail.ActiveTestsetID {
				tsVerNum = ts.VersionNum
				tsCaseCount = ts.CaseCount
			}
		}
		items = append(items, store.AdminProblemListItem{
			ID:                      p.detail.ID,
			Code:                    p.detail.Code,
			Slug:                    p.detail.Slug,
			Title:                   p.detail.Title,
			Difficulty:              p.detail.Difficulty,
			Visibility:              p.detail.Visibility,
			Tags:                    slices.Clone(p.detail.Tags),
			TimeLimitMs:             p.detail.TimeLimitMs,
			MemoryLimitMb:           p.detail.MemoryLimitMb,
			ActiveVersionID:         p.detail.ActiveVersionID,
			ActiveVersionNum:        verNum,
			ActiveTestsetID:         p.detail.ActiveTestsetID,
			ActiveTestsetVersionNum: tsVerNum,
			ActiveTestsetCaseCount:  tsCaseCount,
			CreatedAt:               p.detail.CreatedAt,
		})
	}
	sort.Slice(items, func(i, j int) bool { return items[i].ID > items[j].ID })
	return store.ListAdminProblemsResult{
		Items: paginate(items, params.Page, params.PageSize),
		Total: len(items),
	}, nil
}

func (m *Memory) CreateAdminProblem(_ context.Context, params store.CreateAdminProblemParams) (store.AdminProblemDetail, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, p := range m.problems {
		if p.detail.Code == params.Code {
			return store.AdminProblemDetail{}, store.ErrProblemCodeTaken
		}
		if p.detail.Slug == params.Slug {
			return store.AdminProblemDetail{}, store.ErrProblemSlugTaken
		}
	}
	now := m.now()
	id := m.nextProblemID
	m.nextProblemID++
	verID := uuid.New()
	detail := store.AdminProblemDetail{
		ID:              id,
		Code:            params.Code,
		Slug:            params.Slug,
		Title:           params.Title,
		Difficulty:      params.Difficulty,
		Visibility:      "DRAFT",
		Tags:            slices.Clone(params.Tags),
		StatementMD:     params.StatementMD,
		TimeLimitMs:     params.TimeLimitMs,
		MemoryLimitMb:   params.MemoryLimitMb,
		Published:       false,
		ActiveVersionID: &verID,
		CreatedAt:       now,
		Versions: []store.AdminProblemVersion{{
			ID:            verID,
			VersionNum:    1,
			StatementMD:   params.StatementMD,
			TimeLimitMs:   params.TimeLimitMs,
			MemoryLimitMb: params.MemoryLimitMb,
			CreatedBy:     params.CreatedBy,
			CreatedAt:     now,
		}},
		TestSets: []store.AdminTestSet{},
		Samples:  []store.Sample{},
	}
	for _, t := range params.Tags {
		if _, exists := m.tags[t]; !exists {
			m.tags[t] = store.AdminTag{Name: t, CreatedAt: now}
		}
	}
	m.problems[id] = &memProblem{detail: detail, sampleCases: map[uuid.UUID][]store.Sample{}}
	return cloneAdminProblemDetail(detail), nil
}

func (m *Memory) GetAdminProblem(_ context.Context, id int64) (store.AdminProblemDetail, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[id]
	if !ok {
		return store.AdminProblemDetail{}, store.ErrNotFound
	}
	return cloneAdminProblemDetail(p.detail), nil
}

func (m *Memory) UpdateAdminProblem(_ context.Context, params store.UpdateAdminProblemParams) (store.AdminProblemDetail, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[params.ID]
	if !ok {
		return store.AdminProblemDetail{}, store.ErrNotFound
	}
	if params.SampleOrdinals != nil && p.detail.ActiveTestsetID != nil {
		if err := m.applyMemSampleOrdinalsLocked(p, *p.detail.ActiveTestsetID, *params.SampleOrdinals); err != nil {
			return store.AdminProblemDetail{}, err
		}
	}
	now := m.now()
	verID := uuid.New()
	nextNum := int32(len(p.detail.Versions) + 1)
	p.detail.Title = params.Title
	p.detail.Difficulty = params.Difficulty
	p.detail.Tags = slices.Clone(params.Tags)
	p.detail.StatementMD = params.StatementMD
	p.detail.TimeLimitMs = params.TimeLimitMs
	p.detail.MemoryLimitMb = params.MemoryLimitMb
	p.detail.ActiveVersionID = &verID
	p.detail.Versions = append([]store.AdminProblemVersion{{
		ID:            verID,
		VersionNum:    nextNum,
		StatementMD:   params.StatementMD,
		TimeLimitMs:   params.TimeLimitMs,
		MemoryLimitMb: params.MemoryLimitMb,
		CreatedBy:     params.UpdatedBy,
		CreatedAt:     now,
	}}, p.detail.Versions...)
	for _, t := range params.Tags {
		if _, exists := m.tags[t]; !exists {
			m.tags[t] = store.AdminTag{Name: t, CreatedAt: now}
		}
	}
	return cloneAdminProblemDetail(p.detail), nil
}

func (m *Memory) PublishAdminProblem(_ context.Context, id int64, visibility string) (store.AdminProblemDetail, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[id]
	if !ok {
		return store.AdminProblemDetail{}, store.ErrNotFound
	}
	if p.detail.ActiveTestsetID == nil {
		return store.AdminProblemDetail{}, store.ErrMissingActiveTestSet
	}
	ready := false
	for _, ts := range p.detail.TestSets {
		if ts.ID == *p.detail.ActiveTestsetID && ts.Status == "READY" && ts.CaseCount > 0 {
			ready = true
			break
		}
	}
	if !ready {
		return store.AdminProblemDetail{}, store.ErrMissingActiveTestSet
	}
	if visibility == "" {
		visibility = "PUBLIC"
	}
	p.detail.Visibility = visibility
	p.detail.Published = visibility == "PUBLIC"
	return cloneAdminProblemDetail(p.detail), nil
}

func (m *Memory) ArchiveAdminProblem(_ context.Context, id int64) (store.AdminProblemDetail, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[id]
	if !ok {
		return store.AdminProblemDetail{}, store.ErrNotFound
	}
	p.detail.Visibility = "ARCHIVED"
	p.detail.Published = false
	return cloneAdminProblemDetail(p.detail), nil
}

func (m *Memory) UploadAdminProblemTestSetZIP(_ context.Context, problemID int64, userID uuid.UUID, archiveReader io.Reader, sampleOrdinals []int32, checker *store.TestSetCheckerOptions) (store.AdminTestSet, error) {
	checkerType := store.CheckerTypeStandard
	var checkerCfg store.CheckerConfig
	if checker != nil {
		var err error
		checkerType, _, checkerCfg, err = store.NormalizeTestSetChecker(checker.CheckerType, checker.CheckerConfig)
		if err != nil {
			return store.AdminTestSet{}, store.ErrInvalidTestSet
		}
	}
	archive, err := testset.ParseZIP(archiveReader)
	if err != nil {
		return store.AdminTestSet{}, store.ErrInvalidTestSet
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[problemID]
	if !ok {
		return store.AdminTestSet{}, store.ErrNotFound
	}
	ts, samples, err := buildMemTestSet(p, userID, m.now(), archive, sampleOrdinals)
	if err != nil {
		return store.AdminTestSet{}, err
	}
	ts.CheckerType = checkerType
	ts.CheckerConfig = checkerCfg
	p.detail.TestSets = append([]store.AdminTestSet{ts}, p.detail.TestSets...)
	p.sampleCases[ts.ID] = samples
	return ts, nil
}

func (m *Memory) UploadAdminProblemTestSetCases(_ context.Context, problemID int64, userID uuid.UUID, cases []testset.Case, checker *store.TestSetCheckerOptions) (store.AdminTestSet, error) {
	checkerType := store.CheckerTypeStandard
	var checkerCfg store.CheckerConfig
	if checker != nil {
		var err error
		checkerType, _, checkerCfg, err = store.NormalizeTestSetChecker(checker.CheckerType, checker.CheckerConfig)
		if err != nil {
			return store.AdminTestSet{}, store.ErrInvalidTestSet
		}
	}
	archive, err := testset.BuildArchive(cases)
	if err != nil {
		return store.AdminTestSet{}, store.ErrInvalidTestSet
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[problemID]
	if !ok {
		return store.AdminTestSet{}, store.ErrNotFound
	}
	var sampleOrds []int32
	for _, c := range archive.Cases {
		if c.IsSample {
			sampleOrds = append(sampleOrds, c.Ordinal)
		}
	}
	ts, samples, err := buildMemTestSet(p, userID, m.now(), archive, sampleOrds)
	if err != nil {
		return store.AdminTestSet{}, err
	}
	ts.CheckerType = checkerType
	ts.CheckerConfig = checkerCfg
	p.detail.TestSets = append([]store.AdminTestSet{ts}, p.detail.TestSets...)
	p.sampleCases[ts.ID] = samples
	return ts, nil
}

func buildMemTestSet(p *memProblem, userID uuid.UUID, now time.Time, archive testset.Archive, sampleOrdinals []int32) (store.AdminTestSet, []store.Sample, error) {
	sampleSet := map[int32]bool{}
	for _, ord := range sampleOrdinals {
		if ord < 1 || int(ord) > len(archive.Cases) {
			return store.AdminTestSet{}, nil, store.ErrInvalidTestSet
		}
		sampleSet[ord] = true
	}
	tsID := uuid.New()
	var totalBytes int64
	manifests := make([]store.AdminTestCaseManifest, 0, len(archive.Cases))
	allCases := make([]store.Sample, 0, len(archive.Cases))
	for _, c := range archive.Cases {
		totalBytes += int64(len(c.Input)) + int64(len(c.Output))
		manifests = append(manifests, store.AdminTestCaseManifest{
			Ordinal:      c.Ordinal,
			IsSample:     sampleSet[c.Ordinal],
			InputBytes:   int64(len(c.Input)),
			OutputBytes:  int64(len(c.Output)),
			InputSHA256:  c.InputSHA256,
			OutputSHA256: c.OutputSHA256,
		})
		allCases = append(allCases, store.Sample{Input: string(c.Input), Output: string(c.Output)})
	}
	ts := store.AdminTestSet{
		ID:                     tsID,
		VersionNum:             int32(len(p.detail.TestSets) + 1),
		CaseCount:              int32(len(archive.Cases)),
		TotalUncompressedBytes: totalBytes,
		ArchiveSHA256:          archive.SHA256,
		CheckerType:            "standard",
		Status:                 "READY",
		CreatedBy:              userID,
		CreatedAt:              now,
		Manifests:              manifests,
	}
	return ts, allCases, nil
}

func (m *Memory) applyMemSampleOrdinalsLocked(p *memProblem, testSetID uuid.UUID, ordinals []int32) error {
	for idx := range p.detail.TestSets {
		if p.detail.TestSets[idx].ID != testSetID {
			continue
		}
		sampleSet := map[int32]bool{}
		for _, ord := range ordinals {
			if ord < 1 || ord > p.detail.TestSets[idx].CaseCount {
				return store.ErrInvalidTestSet
			}
			sampleSet[ord] = true
		}
		var newSamples []store.Sample
		allCases := p.sampleCases[testSetID]
		for mIdx := range p.detail.TestSets[idx].Manifests {
			ord := p.detail.TestSets[idx].Manifests[mIdx].Ordinal
			isSample := sampleSet[ord]
			p.detail.TestSets[idx].Manifests[mIdx].IsSample = isSample
			if isSample && int(ord-1) < len(allCases) {
				newSamples = append(newSamples, allCases[ord-1])
			}
		}
		if p.detail.ActiveTestsetID != nil && *p.detail.ActiveTestsetID == testSetID {
			if newSamples == nil {
				newSamples = []store.Sample{}
			}
			p.detail.Samples = newSamples
		}
		return nil
	}
	return store.ErrNotFound
}

func (m *Memory) ActivateAdminProblemTestSet(_ context.Context, problemID int64, testSetID uuid.UUID, sampleOrdinals *[]int32, checker *store.TestSetCheckerOptions) (store.AdminProblemDetail, error) {
	var checkerType string
	var checkerCfg store.CheckerConfig
	if checker != nil {
		var err error
		checkerType, _, checkerCfg, err = store.NormalizeTestSetChecker(checker.CheckerType, checker.CheckerConfig)
		if err != nil {
			return store.AdminProblemDetail{}, store.ErrInvalidTestSet
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[problemID]
	if !ok {
		return store.AdminProblemDetail{}, store.ErrNotFound
	}
	var target *store.AdminTestSet
	for idx := range p.detail.TestSets {
		if p.detail.TestSets[idx].ID == testSetID {
			target = &p.detail.TestSets[idx]
			break
		}
	}
	if target == nil {
		return store.AdminProblemDetail{}, store.ErrNotFound
	}
	if target.Status != "READY" || target.CaseCount <= 0 {
		return store.AdminProblemDetail{}, store.ErrTestSetNotReady
	}
	if checker != nil {
		target.CheckerType = checkerType
		target.CheckerConfig = checkerCfg
	}
	p.detail.ActiveTestsetID = &testSetID
	if sampleOrdinals != nil {
		if err := m.applyMemSampleOrdinalsLocked(p, testSetID, *sampleOrdinals); err != nil {
			return store.AdminProblemDetail{}, err
		}
	} else {
		var samples []store.Sample
		allCases := p.sampleCases[testSetID]
		for _, mf := range target.Manifests {
			if mf.IsSample && int(mf.Ordinal-1) < len(allCases) {
				samples = append(samples, allCases[mf.Ordinal-1])
			}
		}
		if samples == nil {
			samples = []store.Sample{}
		}
		p.detail.Samples = samples
	}
	return cloneAdminProblemDetail(p.detail), nil
}

func (m *Memory) CreateSolutionVerification(_ context.Context, params store.CreateSolutionVerificationParams) (store.SolutionVerification, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[params.ProblemID]
	if !ok {
		return store.SolutionVerification{}, store.ErrNotFound
	}
	var targetID uuid.UUID
	if params.TestSetID != nil {
		targetID = *params.TestSetID
	} else if p.detail.ActiveTestsetID != nil {
		targetID = *p.detail.ActiveTestsetID
	} else {
		return store.SolutionVerification{}, store.ErrMissingActiveTestSet
	}
	var targetTS *store.AdminTestSet
	for idx := range p.detail.TestSets {
		if p.detail.TestSets[idx].ID == targetID {
			targetTS = &p.detail.TestSets[idx]
			break
		}
	}
	if targetTS == nil {
		return store.SolutionVerification{}, store.ErrNotFound
	}
	if targetTS.Status != "READY" || targetTS.CaseCount <= 0 {
		return store.SolutionVerification{}, store.ErrTestSetNotReady
	}
	v := store.SolutionVerification{
		ID:               uuid.New(),
		ProblemID:        params.ProblemID,
		ProblemVersionID: p.detail.ActiveVersionID,
		TestSetID:        targetID,
		Language:         params.Language,
		Status:           "PENDING",
		TotalCount:       targetTS.CaseCount,
		Cases:            []store.SolutionVerificationCase{},
		CreatedAt:        m.now(),
	}
	m.verifications[v.ID] = v
	return v, nil
}

func (m *Memory) GetSolutionVerification(_ context.Context, problemID int64, verificationID uuid.UUID) (store.SolutionVerification, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.verifications[verificationID]
	if !ok || v.ProblemID != problemID {
		return store.SolutionVerification{}, store.ErrNotFound
	}
	return v, nil
}

func (m *Memory) ListAdminTags(_ context.Context) ([]store.AdminTag, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]store.AdminTag, 0, len(m.tags))
	for _, t := range m.tags {
		count := 0
		for _, p := range m.problems {
			if slices.Contains(p.detail.Tags, t.Name) {
				count++
			}
		}
		t.ProblemCount = count
		out = append(out, t)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].ProblemCount != out[j].ProblemCount {
			return out[i].ProblemCount > out[j].ProblemCount
		}
		return out[i].Name < out[j].Name
	})
	return out, nil
}

func (m *Memory) CreateAdminTag(_ context.Context, name string, _ uuid.UUID) (store.AdminTag, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, exists := m.tags[name]; exists {
		return store.AdminTag{}, store.ErrTagExists
	}
	tag := store.AdminTag{Name: name, CreatedAt: m.now()}
	m.tags[name] = tag
	return tag, nil
}

func (m *Memory) RejudgeSubmission(_ context.Context, _ uuid.UUID) (store.RejudgeSubmissionResult, error) {
	return store.RejudgeSubmissionResult{}, store.ErrNotFound
}

func (m *Memory) CancelSubmission(_ context.Context, _ uuid.UUID) (store.CancelSubmissionResult, error) {
	return store.CancelSubmissionResult{}, store.ErrNotFound
}

func (m *Memory) ListSubmissionAttempts(_ context.Context, _ uuid.UUID) ([]store.JudgeAttempt, error) {
	return nil, store.ErrNotFound
}

func (m *Memory) RejudgeProblem(_ context.Context, problemID int64, actorID uuid.UUID) (store.RejudgeBatch, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.problems[problemID]
	if !ok {
		return store.RejudgeBatch{}, store.ErrNotFound
	}
	if p.detail.ActiveTestsetID == nil {
		return store.RejudgeBatch{}, store.ErrMissingActiveTestSet
	}
	now := m.now()
	return store.RejudgeBatch{
		ID:           uuid.New(),
		ProblemID:    &problemID,
		ProblemCode:  p.detail.Code,
		ProblemTitle: p.detail.Title,
		TestSetID:    p.detail.ActiveTestsetID,
		RequestedBy:  actorID,
		TotalCount:   0,
		Status:       "FINISHED",
		CreatedAt:    now,
		FinishedAt:   &now,
	}, nil
}

func (m *Memory) GetRejudgeBatch(_ context.Context, _ uuid.UUID) (store.RejudgeBatch, error) {
	return store.RejudgeBatch{}, store.ErrNotFound
}

func (m *Memory) ListRejudgeBatches(_ context.Context, _, _ int) (store.ListRejudgeBatchesResult, error) {
	return store.ListRejudgeBatchesResult{Items: []store.RejudgeBatch{}}, nil
}

func (m *Memory) GetQueueOverviewDB(_ context.Context) (store.QueueOverviewDB, error) {
	return store.QueueOverviewDB{}, nil
}

func (m *Memory) GetDailyCheckIn(_ context.Context, userID uuid.UUID, checkInDate string) (store.DailyCheckInStatus, error) {
	m.mu.Lock()
	records := slices.Clone(m.checkIns[userID])
	m.mu.Unlock()
	return store.SummarizeDailyCheckIns(records, checkInDate)
}

func (m *Memory) CreateDailyCheckIn(_ context.Context, params store.CreateDailyCheckInParams) (store.DailyCheckInStatus, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	records := slices.Clone(m.checkIns[params.UserID])
	for _, record := range records {
		if record.CheckInDate == params.CheckInDate {
			return store.SummarizeDailyCheckIns(records, params.CheckInDate)
		}
	}
	if store.HasCheckInOnLocalDate(records, params.CheckInDate, params.Location) {
		return store.DailyCheckInStatus{}, store.ErrAlreadyCheckedIn
	}
	records = append(records, store.DailyCheckInRecord{
		CheckInDate: params.CheckInDate,
		CheckedAt:   params.CheckedAt.UTC(),
		Fortune:     params.Fortune,
		Quote:       params.Quote,
	})
	sort.Slice(records, func(i, j int) bool { return records[i].CheckInDate > records[j].CheckInDate })
	status, err := store.SummarizeDailyCheckIns(records, params.CheckInDate)
	if err != nil {
		return store.DailyCheckInStatus{}, err
	}
	m.checkIns[params.UserID] = records
	return status, nil
}

// JudgeActivity reports an empty pulse: the in-memory store keeps no historical submissions.
func (m *Memory) JudgeActivity(_ context.Context, windowHours int) (store.JudgeActivityStats, error) {
	if windowHours <= 0 {
		windowHours = 24
	}
	start := time.Now().Truncate(time.Hour)
	buckets := make([]store.JudgeActivityBucket, 0, windowHours)
	for i := range windowHours {
		buckets = append(buckets, store.JudgeActivityBucket{Hour: start.Add(-time.Duration(windowHours-1-i) * time.Hour)})
	}
	return store.JudgeActivityStats{WindowHours: windowHours, Buckets: buckets}, nil
}

func cloneAdminProblemDetail(d store.AdminProblemDetail) store.AdminProblemDetail {
	d.Tags = slices.Clone(d.Tags)
	d.Versions = slices.Clone(d.Versions)
	d.TestSets = slices.Clone(d.TestSets)
	d.Samples = slices.Clone(d.Samples)
	return d
}
