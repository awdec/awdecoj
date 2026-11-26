// Package storetest provides an in-memory store.Store for auth, session,
// invitation and admin tests. It mirrors the transactional semantics of the
// PostgreSQL implementation (a failed registration consumes no invitation, a
// rejected admin change leaves no partial state) without needing a database.
package storetest

import (
	"context"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

// Memory implements the user/session/invitation/audit subset of store.Store.
// Problem and submission methods are inherited from the embedded nil
// interface and panic if called, which keeps accidental use loud.
type Memory struct {
	store.Store

	mu          sync.Mutex
	users       map[uuid.UUID]store.User
	sessions    map[uuid.UUID]store.Session
	invitations map[uuid.UUID]store.InvitationCode
	audits      []store.CreateAuditLogParams
	now         func() time.Time

	// RegisterErr, when set, is returned by RegisterUser after validation and
	// before any mutation, simulating a database failure mid-transaction.
	RegisterErr error
}

func NewMemory() *Memory {
	return &Memory{
		users:       map[uuid.UUID]store.User{},
		sessions:    map[uuid.UUID]store.Session{},
		invitations: map[uuid.UUID]store.InvitationCode{},
		now:         time.Now,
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

func (m *Memory) GetUserProfileStats(context.Context, uuid.UUID) (store.UserProfileStats, error) {
	return store.UserProfileStats{}, nil
}

func (m *Memory) ListUserLanguageStats(context.Context, uuid.UUID) ([]store.UserLanguageStat, error) {
	return []store.UserLanguageStat{}, nil
}

func (m *Memory) ListUserHeatmap(context.Context, uuid.UUID) ([]store.UserHeatmapPoint, error) {
	return []store.UserHeatmapPoint{}, nil
}

func (m *Memory) ListRecentSubmissionsForUser(context.Context, uuid.UUID, int) ([]store.SubmissionListItem, error) {
	return []store.SubmissionListItem{}, nil
}

func (m *Memory) ListAllSubmissions(context.Context, store.ListSubmissionsParams) (store.ListSubmissionsResult, error) {
	return store.ListSubmissionsResult{Items: []store.SubmissionListItem{}}, nil
}

func (m *Memory) GetSubmissionByID(context.Context, uuid.UUID) (store.Submission, error) {
	return store.Submission{}, store.ErrNotFound
}
