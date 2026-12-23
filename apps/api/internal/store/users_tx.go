package store

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

const (
	pgUniqueViolation        = "23505"
	usersUsernameConstraint  = "users_username_key"
	usersEmailUniqueIndex    = "users_email_unique_idx"
	defaultRegistrationRole  = "user"
	userStatusDisabledString = "DISABLED"
)

// inTx runs fn inside a transaction, rolling back on any error.
func (p *Postgres) inTx(ctx context.Context, fn func(q *sqldb.Queries) error) error {
	tx, err := p.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	// Rollback after a successful commit is a no-op.
	defer func() { _ = tx.Rollback(ctx) }()

	if err := fn(p.q.WithTx(tx)); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}

// mapUserUniqueViolation converts users unique-constraint failures into
// domain errors so callers can answer 409 instead of 500.
func mapUserUniqueViolation(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != pgUniqueViolation {
		return err
	}
	switch pgErr.ConstraintName {
	case usersUsernameConstraint:
		return ErrUsernameTaken
	case usersEmailUniqueIndex:
		return ErrEmailTaken
	default:
		return err
	}
}

// RegisterUser consumes one invitation use and creates the user in a single
// transaction so a failed insert (e.g. concurrent duplicate username) never
// leaks invitation quota.
func (p *Postgres) RegisterUser(ctx context.Context, params RegisterUserParams) (User, error) {
	var user User
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		invite, err := q.ConsumeInvitationCode(ctx, params.InviteCode)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvitationUnavailable
		}
		if err != nil {
			return fmt.Errorf("consume invitation code: %w", err)
		}

		inviteID := invite.ID
		row, err := q.CreateUser(ctx, sqldb.CreateUserParams{
			Username:     params.Username,
			Email:        params.Email,
			DisplayName:  params.DisplayName,
			PasswordHash: params.PasswordHash,
			InviteCodeID: uuidToPgtype(&inviteID),
		})
		if err != nil {
			if mapped := mapUserUniqueViolation(err); mapped != err {
				return mapped
			}
			return fmt.Errorf("create user: %w", err)
		}

		if err := q.SetUserRoles(ctx, sqldb.SetUserRolesParams{
			UserID: row.ID,
			Roles:  []string{defaultRegistrationRole},
		}); err != nil {
			return fmt.Errorf("set default user role: %w", err)
		}

		user = dbUserToUser(row)
		user.Roles = []string{defaultRegistrationRole}
		return nil
	})
	if err != nil {
		return User{}, err
	}
	return user, nil
}

// UpdateUserProfile writes profile fields and, optionally, a new password in
// one transaction. A password change revokes every other session.
func (p *Postgres) UpdateUserProfile(ctx context.Context, params UpdateUserProfileParams) (User, error) {
	var user User
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		row, err := q.UpdateUserProfile(ctx, sqldb.UpdateUserProfileParams{
			ID:          params.ID,
			DisplayName: params.DisplayName,
			Email:       params.Email,
			Bio:         params.Bio,
			AvatarID:    params.AvatarID,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			if mapped := mapUserUniqueViolation(err); mapped != err {
				return mapped
			}
			return fmt.Errorf("update user profile: %w", err)
		}
		user = dbUserToUser(row)

		if params.PasswordHash == nil {
			return nil
		}
		if _, err := q.UpdateUserPassword(ctx, sqldb.UpdateUserPasswordParams{
			ID:           params.ID,
			PasswordHash: *params.PasswordHash,
		}); err != nil {
			return fmt.Errorf("update user password: %w", err)
		}
		user.PasswordHash = *params.PasswordHash

		if params.KeepSessionID != nil {
			if _, err := q.RevokeOtherSessions(ctx, sqldb.RevokeOtherSessionsParams{
				UserID:           params.ID,
				CurrentSessionID: *params.KeepSessionID,
			}); err != nil {
				return fmt.Errorf("revoke other sessions: %w", err)
			}
			return nil
		}
		if _, err := q.RevokeAllUserSessions(ctx, params.ID); err != nil {
			return fmt.Errorf("revoke all user sessions: %w", err)
		}
		return nil
	})
	if err != nil {
		return User{}, err
	}
	if err := p.attachUserRoles(ctx, &user); err != nil {
		return User{}, err
	}
	return user, nil
}

// AdminUpdateUser applies status and role changes atomically. Admin mutations
// are serialized with an advisory lock and rejected with ErrLastAdmin when
// they would leave the site without an ACTIVE admin.
func (p *Postgres) AdminUpdateUser(ctx context.Context, params AdminUpdateUserParams) (User, error) {
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		if err := q.LockAdminMutations(ctx); err != nil {
			return fmt.Errorf("lock admin mutations: %w", err)
		}
		if _, err := q.GetUserByID(ctx, params.ID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return fmt.Errorf("get user: %w", err)
		}

		if params.Status != nil {
			if _, err := q.UpdateUserStatus(ctx, sqldb.UpdateUserStatusParams{
				ID:     params.ID,
				Status: *params.Status,
			}); err != nil {
				return fmt.Errorf("update user status: %w", err)
			}
			if *params.Status == userStatusDisabledString {
				if _, err := q.RevokeAllUserSessions(ctx, params.ID); err != nil {
					return fmt.Errorf("revoke user sessions: %w", err)
				}
			}
		}

		if params.Roles != nil {
			if err := q.DeleteUserRoles(ctx, params.ID); err != nil {
				return fmt.Errorf("delete user roles: %w", err)
			}
			if len(*params.Roles) > 0 {
				if err := q.SetUserRoles(ctx, sqldb.SetUserRolesParams{
					UserID: params.ID,
					Roles:  *params.Roles,
				}); err != nil {
					return fmt.Errorf("set user roles: %w", err)
				}
			}
		}

		admins, err := q.CountActiveAdmins(ctx)
		if err != nil {
			return fmt.Errorf("count active admins: %w", err)
		}
		if admins < 1 {
			return ErrLastAdmin
		}
		return nil
	})
	if err != nil {
		return User{}, err
	}
	return p.GetUserByID(ctx, params.ID)
}
