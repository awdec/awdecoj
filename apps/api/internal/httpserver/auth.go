package httpserver

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/sanitize"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

type registerRequest struct {
	Username   string  `json:"username"`
	Password   string  `json:"password"`
	InviteCode string  `json:"inviteCode"`
	Email      *string `json:"email"`
}

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type authUserResponse struct {
	ID          uuid.UUID `json:"id"`
	Username    string    `json:"username"`
	Email       *string   `json:"email"`
	DisplayName string    `json:"displayName"`
	Bio         string    `json:"bio"`
	AvatarID    int16     `json:"avatarId"`
	Roles       []string  `json:"roles"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"createdAt"`
}

type authResponse struct {
	User authUserResponse `json:"user"`
}

func userToAuthResponse(user store.User) authUserResponse {
	return authUserResponse{
		ID:          user.ID,
		Username:    user.Username,
		Email:       user.Email,
		DisplayName: user.DisplayName,
		Bio:         user.Bio,
		AvatarID:    user.AvatarID,
		Roles:       user.Roles,
		Status:      user.Status,
		CreatedAt:   user.CreatedAt,
	}
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	if allowed, retry := s.authIPLimiter.Allow(clientIP(r)); !allowed {
		w.Header().Set("Retry-After", retrySeconds(retry))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many registration attempts")
		return
	}

	var req registerRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	user, token, err := s.authService.Register(r.Context(), auth.RegisterParams{
		Username:   req.Username,
		Password:   req.Password,
		InviteCode: req.InviteCode,
		Email:      req.Email,
		UserAgent:  r.UserAgent(),
		IPPrefix:   clientIPPrefix(r),
	})
	if err != nil {
		s.recordAuditOptionalActor(r, nil, "auth.register_failed", "user", strings.ToLower(strings.TrimSpace(req.Username)), map[string]any{
			"reason":    err.Error(),
			"ip_prefix": clientIPPrefix(r),
		})
		s.handleAuthError(w, r, "register", err)
		return
	}

	s.setSessionCookie(w, token)
	s.recordAudit(r, user.ID, "auth.register", "user", user.ID.String(), nil)
	writeJSON(w, http.StatusCreated, authResponse{User: userToAuthResponse(user)})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if allowed, retry := s.authIPLimiter.Allow(clientIP(r)); !allowed {
		w.Header().Set("Retry-After", retrySeconds(retry))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many login attempts")
		return
	}

	var req loginRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	user, token, err := s.authService.Login(r.Context(), auth.LoginParams{
		Username:  req.Username,
		Password:  req.Password,
		UserAgent: r.UserAgent(),
		IPPrefix:  clientIPPrefix(r),
	})
	if err != nil {
		s.recordAuditOptionalActor(r, nil, "auth.login_failed", "user", strings.ToLower(strings.TrimSpace(req.Username)), map[string]any{
			"reason":    err.Error(),
			"ip_prefix": clientIPPrefix(r),
		})
		s.handleAuthError(w, r, "login", err)
		return
	}

	s.setSessionCookie(w, token)
	s.recordAudit(r, user.ID, "auth.login", "user", user.ID.String(), nil)
	writeJSON(w, http.StatusOK, authResponse{User: userToAuthResponse(user)})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	token, _ := sessionTokenFromRequest(r)
	var actorID *uuid.UUID
	targetID := ""
	if token != "" {
		if user, _, err := s.authService.ValidateSession(r.Context(), token); err == nil {
			actorID = &user.ID
			targetID = user.ID.String()
		}
		if err := s.authService.Logout(r.Context(), token); err != nil {
			s.internalError(w, r, "logout", err)
			return
		}
	}
	s.clearSessionCookie(w)
	if actorID != nil {
		s.recordAuditOptionalActor(r, actorID, "auth.logout", "user", targetID, nil)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleGetMe(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	writeJSON(w, http.StatusOK, authResponse{User: userToAuthResponse(user)})
}

type updateMeRequest struct {
	DisplayName     *string `json:"displayName"`
	Email           *string `json:"email"`
	Bio             *string `json:"bio"`
	AvatarID        *int16  `json:"avatarId"`
	CurrentPassword *string `json:"currentPassword"`
	NewPassword     *string `json:"newPassword"`
}

func (s *Server) handleUpdateMe(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	sess, _ := SessionFromContext(r.Context())

	var req updateMeRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	// Validate every field (including the current password) before writing
	// anything, so a rejected request never leaves a partial update behind.
	displayName := user.DisplayName
	if req.DisplayName != nil {
		displayName = sanitize.PlainText(*req.DisplayName, false)
		if displayName == "" {
			writeError(w, http.StatusBadRequest, "invalid_display_name", "displayName must contain valid characters")
			return
		}
		if len([]rune(displayName)) > 64 {
			writeError(w, http.StatusBadRequest, "invalid_display_name", "displayName exceeds 64 characters")
			return
		}
	}

	email := user.Email
	if req.Email != nil {
		trimmed := strings.TrimSpace(*req.Email)
		if trimmed == "" {
			email = nil
		} else {
			if len(trimmed) > 254 || !strings.Contains(trimmed, "@") {
				writeError(w, http.StatusBadRequest, "invalid_email", "invalid email format")
				return
			}
			if existing, err := s.store.GetUserByEmail(r.Context(), trimmed); err == nil && existing.ID != user.ID {
				writeError(w, http.StatusConflict, "email_exists", "email is already taken")
				return
			} else if err != nil && !errors.Is(err, store.ErrNotFound) {
				s.internalError(w, r, "check email uniqueness", err)
				return
			}
			email = &trimmed
		}
	}

	if req.AvatarID != nil && (*req.AvatarID < 0 || *req.AvatarID > 20) {
		writeError(w, http.StatusBadRequest, "invalid_avatar", "avatarId must be between 0 and 20")
		return
	}

	bio := user.Bio
	if req.Bio != nil {
		bio = sanitize.PlainText(*req.Bio, true)
		if len([]rune(bio)) > 512 {
			writeError(w, http.StatusBadRequest, "invalid_bio", "bio exceeds 512 characters")
			return
		}
	}

	var newHash *string
	if req.NewPassword != nil {
		if req.CurrentPassword == nil {
			writeError(w, http.StatusBadRequest, "invalid_password", "currentPassword is required")
			return
		}
		if len(*req.NewPassword) < 8 || len(*req.NewPassword) > 128 {
			writeError(w, http.StatusBadRequest, "invalid_password", "newPassword must be 8-128 characters")
			return
		}
		ok, err := auth.VerifyPassword(*req.CurrentPassword, user.PasswordHash)
		if err != nil || !ok {
			writeError(w, http.StatusBadRequest, "invalid_password", "currentPassword is incorrect")
			return
		}
		hash, err := auth.HashPassword(*req.NewPassword)
		if err != nil {
			s.internalError(w, r, "hash new password", err)
			return
		}
		newHash = &hash
	}

	params := store.UpdateUserProfileParams{
		ID:           user.ID,
		DisplayName:  displayName,
		Email:        email,
		Bio:          bio,
		AvatarID:     req.AvatarID,
		PasswordHash: newHash,
	}
	if newHash != nil {
		// Keep the session that performed the change; revoke all others.
		params.KeepSessionID = &sess.ID
	}

	updated, err := s.store.UpdateUserProfile(r.Context(), params)
	if errors.Is(err, store.ErrEmailTaken) {
		writeError(w, http.StatusConflict, "email_exists", "email is already taken")
		return
	}
	if err != nil {
		s.internalError(w, r, "update profile", err)
		return
	}

	if newHash != nil {
		s.recordAudit(r, user.ID, "auth.password_changed", "user", user.ID.String(), nil)
	}
	s.recordAudit(r, user.ID, "user.profile_updated", "user", user.ID.String(), nil)
	writeJSON(w, http.StatusOK, authResponse{User: userToAuthResponse(updated)})
}

func (s *Server) handleRevokeOtherSessions(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	sess, _ := SessionFromContext(r.Context())
	if err := s.store.RevokeOtherSessions(r.Context(), user.ID, sess.ID); err != nil {
		s.internalError(w, r, "revoke other sessions", err)
		return
	}
	s.recordAudit(r, user.ID, "auth.sessions_revoked_others", "user", user.ID.String(), nil)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleGetUserProfile(w http.ResponseWriter, r *http.Request) {
	username := strings.ToLower(chiURLParam(r, "username"))
	judgeMode := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("judgeMode")))
	if judgeMode != "" && !isSupportedJudgeMode(judgeMode) {
		writeError(w, http.StatusBadRequest, "invalid_judge_mode", "judgeMode must be icpc or ioi")
		return
	}
	profile, err := s.store.GetUserByUsername(r.Context(), username)
	if errors.Is(err, store.ErrNotFound) || (err == nil && profile.Status != auth.StatusActive) {
		writeError(w, http.StatusNotFound, "not_found", "user not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get user profile", err)
		return
	}

	// 主页题目统计与各难度通过始终汇总全部赛制，不受 judgeMode 参数影响。
	stats, err := s.store.GetUserProfileStats(r.Context(), profile.ID, "")
	if err != nil {
		s.internalError(w, r, "get user stats", err)
		return
	}

	languageStats, err := s.store.ListUserLanguageStats(r.Context(), profile.ID)
	if err != nil {
		s.internalError(w, r, "get language stats", err)
		return
	}

	heatmap, err := s.store.ListUserHeatmap(r.Context(), profile.ID)
	if err != nil {
		s.internalError(w, r, "get heatmap", err)
		return
	}

	recent, err := s.store.ListRecentSubmissionsForUser(r.Context(), profile.ID, 10, judgeMode)
	if err != nil {
		s.internalError(w, r, "get recent submissions", err)
		return
	}

	writeJSON(w, http.StatusOK, userProfileResponse{
		User: publicUserResponse{
			ID:          profile.ID,
			Username:    profile.Username,
			DisplayName: profile.DisplayName,
			Bio:         profile.Bio,
			AvatarID:    profile.AvatarID,
			CreatedAt:   profile.CreatedAt,
		},
		Stats: userProfileStatsResponse{
			TotalSubmissions:    stats.TotalSubmissions,
			AcceptedSubmissions: stats.AcceptedSubmissions,
			SolvedProblems:      stats.SolvedProblems,
			AttemptedProblems:   stats.AttemptedProblems,
			SolvedByDifficulty: solvedByDifficultyResponse{
				Easy:   stats.SolvedEasy,
				Medium: stats.SolvedMedium,
				Hard:   stats.SolvedHard,
			},
		},
		LanguageStats:     languageStats,
		Heatmap:           heatmap,
		RecentSubmissions: toSubmissionListItemResponses(recent),
	})
}

type publicUserResponse struct {
	ID          uuid.UUID `json:"id"`
	Username    string    `json:"username"`
	DisplayName string    `json:"displayName"`
	Bio         string    `json:"bio"`
	AvatarID    int16     `json:"avatarId"`
	CreatedAt   time.Time `json:"createdAt"`
}

type solvedByDifficultyResponse struct {
	Easy   int `json:"easy"`
	Medium int `json:"medium"`
	Hard   int `json:"hard"`
}

type userProfileStatsResponse struct {
	TotalSubmissions    int                        `json:"totalSubmissions"`
	AcceptedSubmissions int                        `json:"acceptedSubmissions"`
	SolvedProblems      int                        `json:"solvedProblems"`
	AttemptedProblems   int                        `json:"attemptedProblems"`
	SolvedByDifficulty  solvedByDifficultyResponse `json:"solvedByDifficulty"`
}

type userProfileResponse struct {
	User              publicUserResponse           `json:"user"`
	Stats             userProfileStatsResponse     `json:"stats"`
	LanguageStats     []store.UserLanguageStat     `json:"languageStats"`
	Heatmap           []store.UserHeatmapPoint     `json:"heatmap"`
	RecentSubmissions []submissionListItemResponse `json:"recentSubmissions"`
}

func (s *Server) handleAuthError(w http.ResponseWriter, r *http.Request, action string, err error) {
	switch {
	case errors.Is(err, auth.ErrInvalidCredentials):
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "invalid username or password")
	case errors.Is(err, auth.ErrUserDisabled):
		writeError(w, http.StatusUnauthorized, "user_disabled", "user account is disabled")
	case errors.Is(err, auth.ErrUserExists):
		writeError(w, http.StatusConflict, "user_exists", "username is already taken")
	case errors.Is(err, auth.ErrEmailExists):
		writeError(w, http.StatusConflict, "email_exists", "email is already taken")
	case errors.Is(err, auth.ErrInvalidInvite):
		writeError(w, http.StatusBadRequest, "invalid_invite", "invitation code is invalid, expired or exhausted")
	case errors.Is(err, auth.ErrInvalidUsername):
		writeError(w, http.StatusBadRequest, "invalid_username", "username must be 3-24 characters of a-z, 0-9 or underscore")
	case errors.Is(err, auth.ErrInvalidPassword):
		writeError(w, http.StatusBadRequest, "invalid_password", "password must be 8-128 characters")
	case errors.Is(err, auth.ErrInvalidEmail):
		writeError(w, http.StatusBadRequest, "invalid_email", "invalid email format")
	default:
		s.internalError(w, r, action, err)
	}
}

func (s *Server) setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     session.Name(),
		Value:    token,
		Path:     "/",
		MaxAge:   session.MaxAge,
		Expires:  time.Now().Add(session.MaxAge * time.Second),
		HttpOnly: true,
		Secure:   s.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (s *Server) clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     session.Name(),
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   s.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (s *Server) recordAudit(r *http.Request, actorID uuid.UUID, action, targetType, targetID string, metadata map[string]any) {
	s.recordAuditOptionalActor(r, &actorID, action, targetType, targetID, metadata)
}

func (s *Server) recordAuditOptionalActor(r *http.Request, actorID *uuid.UUID, action, targetType, targetID string, metadata map[string]any) {
	if err := s.store.CreateAuditLog(r.Context(), store.CreateAuditLogParams{
		ActorUserID: actorID,
		Action:      action,
		TargetType:  targetType,
		TargetID:    targetID,
		RequestID:   middleware.GetReqID(r.Context()),
		Metadata:    metadata,
	}); err != nil {
		s.logger.Warn("record audit log failed",
			"action", action,
			"target_type", targetType,
			"target_id", targetID,
			"request_id", middleware.GetReqID(r.Context()),
			"error", err,
		)
	}
}

func decodeJSONBody[T any](w http.ResponseWriter, r *http.Request, dst *T) error {
	if mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil ||
		mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		if err != nil {
			return err
		}
		return errors.New("unsupported media type")
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	// Decode through the pointer so JSON null cannot silently become a zero-valued request.
	if err := decoder.Decode(&dst); err != nil {
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) {
			writeError(w, http.StatusRequestEntityTooLarge, "request_too_large", "request body is too large")
			return err
		}
		writeError(w, http.StatusBadRequest, "invalid_json", "request body must be valid JSON")
		return err
	}
	if dst == nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "request body must be a JSON object")
		return errors.New("null request body")
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) {
			writeError(w, http.StatusRequestEntityTooLarge, "request_too_large", "request body is too large")
			return err
		}
		writeError(w, http.StatusBadRequest, "invalid_json", "request body must contain a single JSON object")
		if err != nil {
			return err
		}
		return errors.New("request body contains trailing JSON data")
	}
	return nil
}

func retrySeconds(d time.Duration) string {
	seconds := int(d/time.Second) + 1
	if seconds < 1 {
		seconds = 1
	}
	return strconv.Itoa(seconds)
}

func chiURLParam(r *http.Request, key string) string {
	return strings.TrimSpace(r.PathValue(key))
}

func toSubmissionListItemResponses(items []store.SubmissionListItem) []submissionListItemResponse {
	result := make([]submissionListItemResponse, 0, len(items))
	for _, row := range items {
		result = append(result, submissionListItemResponse{
			ID:       row.ID,
			Username: row.Username,
			Problem: submissionProblem{
				ID:    row.ProblemID,
				Code:  row.ProblemCode,
				Slug:  row.ProblemSlug,
				Title: row.ProblemTitle,
			},
			Language:    row.Language,
			Status:      row.Status,
			Verdict:     row.Verdict,
			JudgeMode:   row.JudgeMode,
			PassedCount: row.PassedCount,
			Score:       row.Score,
			TotalCount:  row.TotalCount,
			CurrentCase: row.CurrentCase,
			TimeMs:      row.TimeMs,
			MemoryKb:    row.MemoryKb,
			CreatedAt:   row.CreatedAt,
			FinishedAt:  row.FinishedAt,
		})
	}
	return result
}
