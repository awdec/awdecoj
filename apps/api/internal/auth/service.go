// Package auth implements registration, login, session issuance and RBAC.
package auth

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/sanitize"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

var (
	ErrInvalidCredentials = errors.New("auth: invalid credentials")
	ErrUserDisabled       = errors.New("auth: user disabled")
	ErrUserExists         = errors.New("auth: user already exists")
	ErrEmailExists        = errors.New("auth: email already exists")
	ErrInvalidInvite      = errors.New("auth: invalid invitation code")
	ErrInvalidUsername    = errors.New("auth: invalid username")
	ErrInvalidPassword    = errors.New("auth: invalid password")
	ErrInvalidEmail       = errors.New("auth: invalid email")
	ErrSessionExpired     = errors.New("auth: session expired")
)

const (
	RoleUser          = "user"
	RoleProblemSetter = "problem_setter"
	RoleAdmin         = "admin"

	StatusPendingBootstrap = "PENDING_BOOTSTRAP"
	StatusActive           = "ACTIVE"
	StatusDisabled         = "DISABLED"

	// SessionDuration matches session.MaxAge (30 days).
	SessionDuration       = 30 * 24 * time.Hour
	sessionRenewThreshold = SessionDuration / 2

	// dummyArgon2Hash equalizes Login timing when a username does not exist.
	dummyArgon2Hash = "$argon2id$v=19$m=65536,t=3,p=2$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
)

var usernamePattern = regexp.MustCompile(`^[a-z0-9_]{3,24}$`)

// Service coordinates authentication operations against the store.
type Service struct {
	store store.Store
	now   func() time.Time
}

func NewService(store store.Store) *Service {
	return &Service{store: store, now: time.Now}
}

func (s *Service) Register(ctx context.Context, params RegisterParams) (store.User, string, error) {
	username := strings.ToLower(strings.TrimSpace(params.Username))
	if !usernamePattern.MatchString(username) {
		return store.User{}, "", ErrInvalidUsername
	}
	if len(params.Password) < 8 || len(params.Password) > 128 {
		return store.User{}, "", ErrInvalidPassword
	}
	if params.Email != nil {
		email := strings.TrimSpace(*params.Email)
		if email == "" {
			params.Email = nil
		} else {
			if len(email) > 254 || !strings.Contains(email, "@") {
				return store.User{}, "", ErrInvalidEmail
			}
			params.Email = &email
			if _, err := s.store.GetUserByEmail(ctx, email); err == nil {
				return store.User{}, "", ErrEmailExists
			} else if !errors.Is(err, store.ErrNotFound) {
				return store.User{}, "", fmt.Errorf("check email uniqueness: %w", err)
			}
		}
	}
	// Fast-path checks give friendly errors without burning an Argon2 hash; the
	// unique constraints inside RegisterUser remain the source of truth.
	if _, err := s.store.GetUserByUsername(ctx, username); err == nil {
		return store.User{}, "", ErrUserExists
	} else if !errors.Is(err, store.ErrNotFound) {
		return store.User{}, "", fmt.Errorf("check username uniqueness: %w", err)
	}

	inviteCode := strings.ToUpper(strings.TrimSpace(params.InviteCode))
	if inviteCode == "" {
		return store.User{}, "", ErrInvalidInvite
	}

	// Hash outside the transaction so the slow KDF never holds row locks.
	passwordHash, err := HashPassword(params.Password)
	if err != nil {
		return store.User{}, "", fmt.Errorf("hash password: %w", err)
	}

	displayName := sanitize.PlainText(params.DisplayName, false)
	if displayName == "" {
		displayName = username
	}

	user, err := s.store.RegisterUser(ctx, store.RegisterUserParams{
		InviteCode:   inviteCode,
		Username:     username,
		Email:        params.Email,
		DisplayName:  displayName,
		PasswordHash: passwordHash,
	})
	switch {
	case errors.Is(err, store.ErrInvitationUnavailable):
		return store.User{}, "", ErrInvalidInvite
	case errors.Is(err, store.ErrUsernameTaken):
		return store.User{}, "", ErrUserExists
	case errors.Is(err, store.ErrEmailTaken):
		return store.User{}, "", ErrEmailExists
	case err != nil:
		return store.User{}, "", fmt.Errorf("register user: %w", err)
	}

	token, err := s.IssueSession(ctx, user.ID, params.UserAgent, params.IPPrefix)
	if err != nil {
		return store.User{}, "", fmt.Errorf("issue session: %w", err)
	}

	return user, token, nil
}

type RegisterParams struct {
	Username    string
	Password    string
	InviteCode  string
	Email       *string
	DisplayName string
	UserAgent   string
	IPPrefix    string
}

func (s *Service) Login(ctx context.Context, params LoginParams) (store.User, string, error) {
	username := strings.ToLower(strings.TrimSpace(params.Username))
	user, err := s.store.GetUserByUsername(ctx, username)
	if errors.Is(err, store.ErrNotFound) {
		_, _ = VerifyPassword(params.Password, dummyArgon2Hash)
		return store.User{}, "", ErrInvalidCredentials
	}
	if err != nil {
		return store.User{}, "", fmt.Errorf("get user: %w", err)
	}

	// Verify the password before inspecting account status so unauthenticated
	// callers cannot enumerate disabled or pending accounts.
	ok, err := VerifyPassword(params.Password, user.PasswordHash)
	if err != nil || !ok {
		return store.User{}, "", ErrInvalidCredentials
	}
	if user.Status == StatusDisabled {
		return store.User{}, "", ErrUserDisabled
	}
	if user.Status != StatusActive {
		return store.User{}, "", ErrInvalidCredentials
	}

	token, err := s.IssueSession(ctx, user.ID, params.UserAgent, params.IPPrefix)
	if err != nil {
		return store.User{}, "", fmt.Errorf("issue session: %w", err)
	}

	return user, token, nil
}

type LoginParams struct {
	Username  string
	Password  string
	UserAgent string
	IPPrefix  string
}

func (s *Service) IssueSession(ctx context.Context, userID uuid.UUID, userAgent, ipPrefix string) (string, error) {
	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		return "", fmt.Errorf("generate session token: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)
	tokenHash := session.Hash(token)

	_, err := s.store.CreateSession(ctx, store.CreateSessionParams{
		UserID:    userID,
		TokenHash: tokenHash,
		UserAgent: userAgent,
		IPPrefix:  ipPrefix,
		ExpiresAt: s.now().Add(SessionDuration),
	})
	if err != nil {
		return "", fmt.Errorf("create session: %w", err)
	}
	return token, nil
}

func (s *Service) ValidateSession(ctx context.Context, token string) (store.User, store.Session, error) {
	user, sess, _, err := s.ValidateAndRenewSession(ctx, token)
	return user, sess, err
}

// ValidateAndRenewSession validates the session token and slides its expiry
// forward once it enters the second half of its lifetime.
func (s *Service) ValidateAndRenewSession(ctx context.Context, token string) (store.User, store.Session, bool, error) {
	tokenHash := session.Hash(token)
	sess, err := s.store.GetSessionByTokenHash(ctx, tokenHash)
	if errors.Is(err, store.ErrNotFound) {
		return store.User{}, store.Session{}, false, ErrSessionExpired
	}
	if err != nil {
		return store.User{}, store.Session{}, false, fmt.Errorf("get session: %w", err)
	}

	user, err := s.store.GetUserByID(ctx, sess.UserID)
	if errors.Is(err, store.ErrNotFound) {
		return store.User{}, store.Session{}, false, ErrSessionExpired
	}
	if err != nil {
		return store.User{}, store.Session{}, false, fmt.Errorf("get user: %w", err)
	}
	if user.Status != StatusActive {
		return store.User{}, store.Session{}, false, ErrUserDisabled
	}

	renewed := false
	now := s.now()
	if sess.ExpiresAt.Sub(now) < sessionRenewThreshold {
		newExpiry := now.Add(SessionDuration)
		if err := s.store.ExtendSession(ctx, sess.ID, newExpiry); err != nil {
			return store.User{}, store.Session{}, false, fmt.Errorf("extend session: %w", err)
		}
		sess.ExpiresAt = newExpiry
		renewed = true
	}

	return user, sess, renewed, nil
}

func (s *Service) Logout(ctx context.Context, token string) error {
	tokenHash := session.Hash(token)
	sess, err := s.store.GetSessionByTokenHash(ctx, tokenHash)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("get session: %w", err)
	}
	return s.store.RevokeSession(ctx, sess.ID)
}

func (s *Service) HasRole(user store.User, role string) bool {
	for _, r := range user.Roles {
		if r == role {
			return true
		}
	}
	return false
}

func (s *Service) IsAdmin(user store.User) bool {
	return s.HasRole(user, RoleAdmin)
}
