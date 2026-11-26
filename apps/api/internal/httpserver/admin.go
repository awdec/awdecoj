package httpserver

import (
	"crypto/rand"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/sanitize"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

type invitationResponse struct {
	ID         uuid.UUID  `json:"id"`
	Code       string     `json:"code"`
	Note       string     `json:"note"`
	MaxUses    int32      `json:"maxUses"`
	UsedCount  int32      `json:"usedCount"`
	ExpiresAt  *time.Time `json:"expiresAt"`
	DisabledAt *time.Time `json:"disabledAt"`
	CreatedBy  *uuid.UUID `json:"createdBy"`
	CreatedAt  time.Time  `json:"createdAt"`
}

type invitationListResponse struct {
	Items      []invitationResponse `json:"items"`
	Page       int                  `json:"page"`
	PageSize   int                  `json:"pageSize"`
	Total      int                  `json:"total"`
	TotalPages int                  `json:"totalPages"`
}

func invitationToResponse(inv store.InvitationCode) invitationResponse {
	return invitationResponse{
		ID:         inv.ID,
		Code:       inv.Code,
		Note:       inv.Note,
		MaxUses:    inv.MaxUses,
		UsedCount:  inv.UsedCount,
		ExpiresAt:  inv.ExpiresAt,
		DisabledAt: inv.DisabledAt,
		CreatedBy:  inv.CreatedBy,
		CreatedAt:  inv.CreatedAt,
	}
}

func (s *Server) handleListInvitations(w http.ResponseWriter, r *http.Request) {
	page, err := intQuery(r, "page", 1, 1, 1_000_000)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page", err.Error())
		return
	}
	pageSize, err := intQuery(r, "pageSize", defaultPageSize, 1, maxPageSize)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page_size", err.Error())
		return
	}

	items, total, err := s.store.ListInvitations(r.Context(), page, pageSize)
	if err != nil {
		s.internalError(w, r, "list invitations", err)
		return
	}

	resp := make([]invitationResponse, 0, len(items))
	for _, inv := range items {
		resp = append(resp, invitationToResponse(inv))
	}

	totalPages := 1
	if total > 0 {
		totalPages = (total + pageSize - 1) / pageSize
	}
	writeJSON(w, http.StatusOK, invitationListResponse{
		Items:      resp,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: totalPages,
	})
}

type createInvitationRequest struct {
	Note      string     `json:"note"`
	MaxUses   int32      `json:"maxUses"`
	ExpiresAt *time.Time `json:"expiresAt"`
}

func (s *Server) handleCreateInvitation(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())

	var req createInvitationRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}
	if req.MaxUses < 0 {
		writeError(w, http.StatusBadRequest, "invalid_max_uses", "maxUses must be >= 0")
		return
	}
	note := sanitize.PlainText(req.Note, false)
	if len([]rune(note)) > 256 {
		writeError(w, http.StatusBadRequest, "invalid_note", "note exceeds 256 characters")
		return
	}

	code, err := generateInviteCode()
	if err != nil {
		s.internalError(w, r, "generate invite code", err)
		return
	}

	inv, err := s.store.CreateInvitation(r.Context(), store.CreateInvitationParams{
		Code:      code,
		Note:      note,
		MaxUses:   req.MaxUses,
		ExpiresAt: req.ExpiresAt,
		CreatedBy: &user.ID,
	})
	if err != nil {
		s.internalError(w, r, "create invitation", err)
		return
	}

	s.recordAudit(r, user.ID, "admin.invitation_created", "invitation", inv.ID.String(), map[string]any{
		"code": inv.Code,
	})
	writeJSON(w, http.StatusCreated, invitationToResponse(inv))
}

type updateInvitationRequest struct {
	Note      *string    `json:"note"`
	MaxUses   *int32     `json:"maxUses"`
	ExpiresAt *time.Time `json:"expiresAt"`
	Disabled  *bool      `json:"disabled"`
}

func (s *Server) handleUpdateInvitation(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())

	id, err := uuid.Parse(chiURLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "invitation not found")
		return
	}

	var req updateInvitationRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	existing, err := s.store.GetInvitationByID(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "invitation not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get invitation", err)
		return
	}

	note := existing.Note
	if req.Note != nil {
		note = sanitize.PlainText(*req.Note, false)
		if len([]rune(note)) > 256 {
			writeError(w, http.StatusBadRequest, "invalid_note", "note exceeds 256 characters")
			return
		}
	}
	maxUses := existing.MaxUses
	if req.MaxUses != nil {
		if *req.MaxUses < 0 {
			writeError(w, http.StatusBadRequest, "invalid_max_uses", "maxUses must be >= 0")
			return
		}
		maxUses = *req.MaxUses
	}
	expiresAt := existing.ExpiresAt
	if req.ExpiresAt != nil {
		expiresAt = req.ExpiresAt
	}
	// Omitting "disabled" must preserve the current state; only an explicit
	// value toggles it, and re-disabling keeps the original timestamp.
	disabledAt := existing.DisabledAt
	if req.Disabled != nil {
		switch {
		case *req.Disabled && existing.DisabledAt == nil:
			now := time.Now()
			disabledAt = &now
		case !*req.Disabled:
			disabledAt = nil
		}
	}

	inv, err := s.store.UpdateInvitation(r.Context(), store.UpdateInvitationParams{
		ID:         id,
		Note:       note,
		MaxUses:    maxUses,
		ExpiresAt:  expiresAt,
		DisabledAt: disabledAt,
	})
	if err != nil {
		s.internalError(w, r, "update invitation", err)
		return
	}

	s.recordAudit(r, user.ID, "admin.invitation_updated", "invitation", inv.ID.String(), nil)
	writeJSON(w, http.StatusOK, invitationToResponse(inv))
}

type adminUserResponse struct {
	ID          uuid.UUID `json:"id"`
	Username    string    `json:"username"`
	Email       *string   `json:"email"`
	DisplayName string    `json:"displayName"`
	Bio         string    `json:"bio"`
	Roles       []string  `json:"roles"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type adminUserListResponse struct {
	Items      []adminUserResponse `json:"items"`
	Page       int                 `json:"page"`
	PageSize   int                 `json:"pageSize"`
	Total      int                 `json:"total"`
	TotalPages int                 `json:"totalPages"`
}

func adminUserToResponse(user store.User) adminUserResponse {
	return adminUserResponse{
		ID:          user.ID,
		Username:    user.Username,
		Email:       user.Email,
		DisplayName: user.DisplayName,
		Bio:         user.Bio,
		Roles:       user.Roles,
		Status:      user.Status,
		CreatedAt:   user.CreatedAt,
		UpdatedAt:   user.UpdatedAt,
	}
}

func (s *Server) handleListUsers(w http.ResponseWriter, r *http.Request) {
	page, err := intQuery(r, "page", 1, 1, 1_000_000)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page", err.Error())
		return
	}
	pageSize, err := intQuery(r, "pageSize", defaultPageSize, 1, maxPageSize)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page_size", err.Error())
		return
	}

	users, total, err := s.store.ListUsers(r.Context(), page, pageSize)
	if err != nil {
		s.internalError(w, r, "list users", err)
		return
	}

	items := make([]adminUserResponse, 0, len(users))
	for _, user := range users {
		items = append(items, adminUserToResponse(user))
	}

	totalPages := 1
	if total > 0 {
		totalPages = (total + pageSize - 1) / pageSize
	}
	writeJSON(w, http.StatusOK, adminUserListResponse{
		Items:      items,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: totalPages,
	})
}

type updateUserRequest struct {
	Status *string   `json:"status"`
	Roles  *[]string `json:"roles"`
}

func (s *Server) handleUpdateUser(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())

	id, err := uuid.Parse(chiURLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "user not found")
		return
	}

	var req updateUserRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	params := store.AdminUpdateUserParams{ID: id}

	if req.Status != nil {
		status := *req.Status
		if status != auth.StatusActive && status != auth.StatusDisabled {
			writeError(w, http.StatusBadRequest, "invalid_status", "status must be ACTIVE or DISABLED")
			return
		}
		if id == actor.ID && status == auth.StatusDisabled {
			writeError(w, http.StatusConflict, "cannot_modify_self", "admins cannot disable their own account")
			return
		}
		params.Status = &status
	}

	if req.Roles != nil {
		roles := make([]string, 0, len(*req.Roles))
		seen := make(map[string]bool, len(*req.Roles))
		for _, role := range *req.Roles {
			if role != auth.RoleUser && role != auth.RoleProblemSetter && role != auth.RoleAdmin {
				writeError(w, http.StatusBadRequest, "invalid_role", "role must be user, problem_setter or admin")
				return
			}
			if !seen[role] {
				seen[role] = true
				roles = append(roles, role)
			}
		}
		if id == actor.ID && !seen[auth.RoleAdmin] {
			writeError(w, http.StatusConflict, "cannot_modify_self", "admins cannot remove their own admin role")
			return
		}
		params.Roles = &roles
	}

	updated, err := s.store.AdminUpdateUser(r.Context(), params)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "user not found")
		return
	case errors.Is(err, store.ErrLastAdmin):
		writeError(w, http.StatusConflict, "last_admin", "at least one active admin must remain")
		return
	case err != nil:
		s.internalError(w, r, "update user", err)
		return
	}

	if params.Status != nil {
		s.recordAudit(r, actor.ID, "admin.user_status_updated", "user", id.String(), map[string]any{
			"status": *params.Status,
		})
	}
	if params.Roles != nil {
		s.recordAudit(r, actor.ID, "admin.user_roles_updated", "user", id.String(), map[string]any{
			"roles": *params.Roles,
		})
	}
	writeJSON(w, http.StatusOK, adminUserToResponse(updated))
}

func generateInviteCode() (string, error) {
	const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	const length = 12
	bytes := make([]byte, length)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	for i, b := range bytes {
		bytes[i] = charset[int(b)%len(charset)]
	}
	return string(bytes), nil
}
