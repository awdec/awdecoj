package auth

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

func TestServiceRegisterSuccessAndValidation(t *testing.T) {
	ctx := context.Background()
	mem := storetest.NewMemory()
	inv := mem.AddInvitation("INVITE2026", 2, nil, nil)
	svc := NewService(mem)

	email := "Alice@Example.COM"
	user, token, err := svc.Register(ctx, RegisterParams{
		Username:   "  Alice_01 ",
		Password:   "supersecret1",
		InviteCode: "  invite2026 ",
		Email:      &email,
		UserAgent:  "test-agent",
		IPPrefix:   "127.0.0.0/24",
	})
	if err != nil {
		t.Fatalf("Register: %v", err)
	}
	if user.Username != "alice_01" {
		t.Errorf("username = %q, want alice_01", user.Username)
	}
	if user.DisplayName != "alice_01" {
		t.Errorf("displayName = %q, want alice_01", user.DisplayName)
	}
	if user.Email == nil || *user.Email != "Alice@Example.COM" {
		t.Errorf("email = %v", user.Email)
	}
	if !svc.HasRole(user, RoleUser) || svc.IsAdmin(user) {
		t.Errorf("unexpected roles: %v", user.Roles)
	}
	if got := mem.Invitation(inv.ID).UsedCount; got != 1 {
		t.Errorf("invite usedCount = %d, want 1", got)
	}

	gotUser, _, err := svc.ValidateSession(ctx, token)
	if err != nil {
		t.Fatalf("ValidateSession: %v", err)
	}
	if gotUser.ID != user.ID {
		t.Errorf("session user = %s, want %s", gotUser.ID, user.ID)
	}
}

func TestServiceRegisterRejectsBadInputsWithoutConsumingInvite(t *testing.T) {
	ctx := context.Background()
	mem := storetest.NewMemory()
	inv := mem.AddInvitation("VALIDCODE", 5, nil, nil)
	expiredAt := time.Now().Add(-time.Hour)
	mem.AddInvitation("EXPIREDCODE", 5, &expiredAt, nil)
	disabledAt := time.Now().Add(-time.Hour)
	mem.AddInvitation("DISABLEDCODE", 5, nil, &disabledAt)
	exhausted := mem.AddInvitation("USEDCODE", 1, nil, nil)

	svc := NewService(mem)
	// Exhaust USEDCODE legitimately first.
	if _, _, err := svc.Register(ctx, RegisterParams{
		Username:   "first_user",
		Password:   "password123",
		InviteCode: exhausted.Code,
	}); err != nil {
		t.Fatalf("first register: %v", err)
	}

	badEmail := "not-an-email"
	cases := []struct {
		name   string
		params RegisterParams
		want   error
	}{
		{
			name:   "short username",
			params: RegisterParams{Username: "ab", Password: "password123", InviteCode: inv.Code},
			want:   ErrInvalidUsername,
		},
		{
			name:   "invalid username chars",
			params: RegisterParams{Username: "bad-name", Password: "password123", InviteCode: inv.Code},
			want:   ErrInvalidUsername,
		},
		{
			name:   "short password",
			params: RegisterParams{Username: "valid_user", Password: "123", InviteCode: inv.Code},
			want:   ErrInvalidPassword,
		},
		{
			name:   "invalid email",
			params: RegisterParams{Username: "valid_user", Password: "password123", InviteCode: inv.Code, Email: &badEmail},
			want:   ErrInvalidEmail,
		},
		{
			name:   "empty invite",
			params: RegisterParams{Username: "valid_user", Password: "password123", InviteCode: "   "},
			want:   ErrInvalidInvite,
		},
		{
			name:   "unknown invite",
			params: RegisterParams{Username: "valid_user", Password: "password123", InviteCode: "NOPE"},
			want:   ErrInvalidInvite,
		},
		{
			name:   "expired invite",
			params: RegisterParams{Username: "valid_user", Password: "password123", InviteCode: "EXPIREDCODE"},
			want:   ErrInvalidInvite,
		},
		{
			name:   "disabled invite",
			params: RegisterParams{Username: "valid_user", Password: "password123", InviteCode: "DISABLEDCODE"},
			want:   ErrInvalidInvite,
		},
		{
			name:   "exhausted invite",
			params: RegisterParams{Username: "valid_user", Password: "password123", InviteCode: "USEDCODE"},
			want:   ErrInvalidInvite,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, _, err := svc.Register(ctx, tc.params)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}

	if got := mem.Invitation(inv.ID).UsedCount; got != 0 {
		t.Fatalf("valid invite usedCount = %d, want 0", got)
	}
}

func TestServiceRegisterErrorMappingAndQuotaPreservation(t *testing.T) {
	ctx := context.Background()
	mem := storetest.NewMemory()
	inv := mem.AddInvitation("ATOMIC1", 1, nil, nil)
	svc := NewService(mem)

	email := "taken@example.com"
	if _, _, err := svc.Register(ctx, RegisterParams{
		Username:   "existing_user",
		Password:   "password123",
		InviteCode: mem.AddInvitation("SETUP1", 1, nil, nil).Code,
		Email:      &email,
	}); err != nil {
		t.Fatalf("setup register: %v", err)
	}

	if _, _, err := svc.Register(ctx, RegisterParams{
		Username:   "existing_user",
		Password:   "password123",
		InviteCode: inv.Code,
	}); !errors.Is(err, ErrUserExists) {
		t.Fatalf("duplicate username err = %v, want ErrUserExists", err)
	}

	dupEmail := "TAKEN@example.com"
	if _, _, err := svc.Register(ctx, RegisterParams{
		Username:   "another_user",
		Password:   "password123",
		InviteCode: inv.Code,
		Email:      &dupEmail,
	}); !errors.Is(err, ErrEmailExists) {
		t.Fatalf("duplicate email err = %v, want ErrEmailExists", err)
	}

	mem.RegisterErr = errors.New("db write failed")
	if _, _, err := svc.Register(ctx, RegisterParams{
		Username:   "another_user",
		Password:   "password123",
		InviteCode: inv.Code,
	}); err == nil {
		t.Fatal("expected error when store fails")
	}

	if got := mem.Invitation(inv.ID).UsedCount; got != 0 {
		t.Fatalf("invite usedCount = %d, want 0 after failed registrations", got)
	}
}

func TestServiceRegisterMapsConcurrentStoreUniqueErrors(t *testing.T) {
	ctx := context.Background()
	for name, tc := range map[string]struct {
		storeErr error
		wantErr  error
	}{
		"username race": {storeErr: store.ErrUsernameTaken, wantErr: ErrUserExists},
		"email race":    {storeErr: store.ErrEmailTaken, wantErr: ErrEmailExists},
	} {
		t.Run(name, func(t *testing.T) {
			mem := storetest.NewMemory()
			inv := mem.AddInvitation("RACE1", 1, nil, nil)
			mem.RegisterErr = tc.storeErr
			svc := NewService(mem)

			_, _, err := svc.Register(ctx, RegisterParams{
				Username:   "race_user",
				Password:   "password123",
				InviteCode: inv.Code,
			})
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err = %v, want %v", err, tc.wantErr)
			}
			if got := mem.Invitation(inv.ID).UsedCount; got != 0 {
				t.Fatalf("invite usedCount = %d, want 0", got)
			}
		})
	}
}

func TestServiceLoginSessionAndLogout(t *testing.T) {
	ctx := context.Background()
	mem := storetest.NewMemory()
	hash, err := hashPassword("correct-pass", testArgon2Params)
	if err != nil {
		t.Fatal(err)
	}
	active := mem.AddUser("alice", hash, StatusActive, RoleUser, RoleAdmin)
	mem.AddUser("bob", hash, StatusDisabled, RoleUser)
	mem.AddUser("pending_admin", "", StatusPendingBootstrap, RoleAdmin)
	svc := NewService(mem)

	if _, _, err := svc.Login(ctx, LoginParams{Username: "unknown", Password: "correct-pass"}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("unknown user err = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := svc.Login(ctx, LoginParams{Username: "alice", Password: "wrong"}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("wrong password err = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := svc.Login(ctx, LoginParams{Username: "bob", Password: "wrong"}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("wrong password for disabled user err = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := svc.Login(ctx, LoginParams{Username: "bob", Password: "correct-pass"}); !errors.Is(err, ErrUserDisabled) {
		t.Fatalf("disabled user err = %v, want ErrUserDisabled", err)
	}
	if _, _, err := svc.Login(ctx, LoginParams{Username: "pending_admin", Password: ""}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("pending bootstrap err = %v, want ErrInvalidCredentials", err)
	}

	user, token, err := svc.Login(ctx, LoginParams{Username: " ALICE ", Password: "correct-pass"})
	if err != nil {
		t.Fatalf("Login: %v", err)
	}
	if user.ID != active.ID || !svc.IsAdmin(user) {
		t.Fatalf("unexpected logged-in user: %+v", user)
	}

	// Fresh session does not renew immediately.
	_, sess, renewed, err := svc.ValidateAndRenewSession(ctx, token)
	if err != nil || renewed {
		t.Fatalf("fresh ValidateAndRenewSession = (renewed=%v, err=%v), want (false, nil)", renewed, err)
	}

	// Session entering the second half of its lifetime is slid forward.
	mem.SetSessionExpiry(sess.ID, time.Now().Add(5*24*time.Hour))
	_, extendedSess, renewed, err := svc.ValidateAndRenewSession(ctx, token)
	if err != nil || !renewed {
		t.Fatalf("near-expiry ValidateAndRenewSession = (renewed=%v, err=%v), want (true, nil)", renewed, err)
	}
	if extendedSess.ExpiresAt.Before(time.Now().Add(29 * 24 * time.Hour)) {
		t.Fatalf("extended expiresAt = %v, want ~30 days from now", extendedSess.ExpiresAt)
	}

	if _, _, err := svc.ValidateSession(ctx, "nonexistent"); !errors.Is(err, ErrSessionExpired) {
		t.Fatalf("invalid token err = %v, want ErrSessionExpired", err)
	}

	if err := svc.Logout(ctx, token); err != nil {
		t.Fatalf("Logout: %v", err)
	}
	if _, _, err := svc.ValidateSession(ctx, token); !errors.Is(err, ErrSessionExpired) {
		t.Fatalf("post-logout ValidateSession err = %v, want ErrSessionExpired", err)
	}
	if err := svc.Logout(ctx, token); err != nil {
		t.Fatalf("idempotent Logout err = %v, want nil", err)
	}
}
