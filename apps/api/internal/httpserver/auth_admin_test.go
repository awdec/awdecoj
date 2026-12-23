package httpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

func newAuthTestServer(dataStore store.Store, authIPLimit int) http.Handler {
	return New(Options{
		Logger:            slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:           "0.3.0-test",
		Store:             dataStore,
		Sessions:          session.New(false),
		AuthIPLimit:       authIPLimit,
		SampleWaitTimeout: -1,
	})
}

func doJSONRequest(t *testing.T, handler http.Handler, method, path string, body any, cookies []*http.Cookie, headers ...[2]string) *httptest.ResponseRecorder {
	t.Helper()
	var bodyReader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal %s %s: %v", method, path, err)
		}
		bodyReader = bytes.NewReader(raw)
	}
	req := httptest.NewRequest(method, path, bodyReader)
	req.Host = "oj.local"
	req.RemoteAddr = "203.0.113.10:12345"
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	for _, h := range headers {
		req.Header.Set(h[0], h[1])
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

func mustHash(t *testing.T, password string) string {
	t.Helper()
	hash, err := auth.HashPassword(password)
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}
	return hash
}

func loginAndGetCookie(t *testing.T, handler http.Handler, username, password string) *http.Cookie {
	t.Helper()
	rec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"username": username,
		"password": password,
	}, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("login %s status = %d, body = %s", username, rec.Code, rec.Body.String())
	}
	for _, c := range rec.Result().Cookies() {
		if c.Name == session.CookieName && c.Value != "" {
			return c
		}
	}
	t.Fatalf("login %s did not set %s cookie", username, session.CookieName)
	return nil
}

func TestAuthGateRejectsUnauthenticatedRequests(t *testing.T) {
	mem := storetest.NewMemory()
	handler := newAuthTestServer(mem, 0)

	protected := [][2]string{
		{http.MethodGet, "/api/v1/me"},
		{http.MethodPatch, "/api/v1/me"},
		{http.MethodGet, "/api/v1/users/someone/profile"},
		{http.MethodGet, "/api/v1/problems"},
		{http.MethodGet, "/api/v1/submissions"},
		{http.MethodGet, "/api/v1/admin/invitations"},
		{http.MethodGet, "/api/v1/admin/users"},
	}
	for _, tc := range protected {
		rec := doJSONRequest(t, handler, tc[0], tc[1], nil, nil)
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s %s status = %d, want 401", tc[0], tc[1], rec.Code)
		}
	}

	// Logout is public and idempotent so expired browsers can clear cookies cleanly.
	logout := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/logout", nil, nil)
	if logout.Code != http.StatusNoContent {
		t.Errorf("POST /api/v1/auth/logout without cookie status = %d, want 204", logout.Code)
	}

	health := doJSONRequest(t, handler, http.MethodGet, "/api/v1/healthz", nil, nil)
	if health.Code != http.StatusOK {
		t.Errorf("GET /api/v1/healthz status = %d, want 200", health.Code)
	}
}

func TestAuthRegisterMeLogoutFlowAndAtomicInvite(t *testing.T) {
	mem := storetest.NewMemory()
	inv := mem.AddInvitation("WELCOME01", 2, nil, nil)
	handler := newAuthTestServer(mem, 0)

	// Invalid invite returns 400 and does not touch VALID invite.
	badInvite := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/register", map[string]any{
		"username":   "new_coder",
		"password":   "strongpass1",
		"inviteCode": "BADCODE",
	}, nil)
	if badInvite.Code != http.StatusBadRequest {
		t.Fatalf("bad invite status = %d, want 400", badInvite.Code)
	}

	// Successful registration issues HttpOnly + SameSite=Lax cookie.
	email := "coder@example.com"
	reg := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/register", map[string]any{
		"username":   "new_coder",
		"password":   "strongpass1",
		"inviteCode": inv.Code,
		"email":      email,
	}, nil)
	if reg.Code != http.StatusCreated {
		t.Fatalf("register status = %d, want 201, body = %s", reg.Code, reg.Body.String())
	}
	if got := mem.Invitation(inv.ID).UsedCount; got != 1 {
		t.Fatalf("invite usedCount = %d, want 1", got)
	}

	var sessionCookie *http.Cookie
	for _, c := range reg.Result().Cookies() {
		if c.Name == session.CookieName {
			sessionCookie = c
		}
	}
	if sessionCookie == nil || !sessionCookie.HttpOnly || sessionCookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("unexpected session cookie: %+v", sessionCookie)
	}

	// Duplicate username / email / DB error must return 409/500 and NOT consume remaining quota.
	dupUser := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/register", map[string]any{
		"username":   "new_coder",
		"password":   "strongpass1",
		"inviteCode": inv.Code,
	}, nil)
	if dupUser.Code != http.StatusConflict {
		t.Fatalf("duplicate username status = %d, want 409", dupUser.Code)
	}
	dupEmail := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/register", map[string]any{
		"username":   "other_coder",
		"password":   "strongpass1",
		"inviteCode": inv.Code,
		"email":      "CODER@example.com",
	}, nil)
	if dupEmail.Code != http.StatusConflict {
		t.Fatalf("duplicate email status = %d, want 409", dupEmail.Code)
	}
	mem.RegisterErr = errors.New("simulated tx failure")
	dbFail := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/register", map[string]any{
		"username":   "other_coder",
		"password":   "strongpass1",
		"inviteCode": inv.Code,
	}, nil)
	if dbFail.Code != http.StatusInternalServerError {
		t.Fatalf("simulated tx failure status = %d, want 500", dbFail.Code)
	}
	mem.RegisterErr = nil
	if got := mem.Invitation(inv.ID).UsedCount; got != 1 {
		t.Fatalf("invite usedCount after failed registrations = %d, want 1", got)
	}

	// /me works with session cookie.
	me := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{sessionCookie})
	if me.Code != http.StatusOK {
		t.Fatalf("GET /me status = %d, want 200", me.Code)
	}

	// Logout revokes session and clears cookie.
	logout := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/logout", nil, []*http.Cookie{sessionCookie})
	if logout.Code != http.StatusNoContent {
		t.Fatalf("logout status = %d, want 204", logout.Code)
	}
	meAfter := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{sessionCookie})
	if meAfter.Code != http.StatusUnauthorized {
		t.Fatalf("GET /me after logout status = %d, want 401", meAfter.Code)
	}
}

func TestAuthRateLimitRetryAfterIsValidInteger(t *testing.T) {
	mem := storetest.NewMemory()
	handler := newAuthTestServer(mem, 1)

	first := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"username": "nobody",
		"password": "password123",
	}, nil)
	if first.Code != http.StatusUnauthorized {
		t.Fatalf("first login status = %d, want 401", first.Code)
	}

	second := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"username": "nobody",
		"password": "password123",
	}, nil)
	if second.Code != http.StatusTooManyRequests {
		t.Fatalf("second login status = %d, want 429", second.Code)
	}

	retryAfter := second.Header().Get("Retry-After")
	seconds, err := strconv.Atoi(retryAfter)
	if err != nil || seconds < 1 || seconds > 60 {
		t.Fatalf("Retry-After = %q (err=%v), want integer in [1, 60]", retryAfter, err)
	}
}

func TestUpdateMeIsAtomicAndPasswordChangeRevokesOtherSessions(t *testing.T) {
	mem := storetest.NewMemory()
	u := mem.AddUser("alice", mustHash(t, "old-password-1"), auth.StatusActive, auth.RoleUser)
	handler := newAuthTestServer(mem, 0)

	cookie1 := loginAndGetCookie(t, handler, "alice", "old-password-1")
	cookie2 := loginAndGetCookie(t, handler, "alice", "old-password-1")

	// Wrong currentPassword must reject WITHOUT mutating displayName or bio.
	badPatch := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me", map[string]any{
		"displayName":     "Mutated Name",
		"bio":             "Should Not Persist",
		"currentPassword": "wrong-password",
		"newPassword":     "new-password-2",
	}, []*http.Cookie{cookie1})
	if badPatch.Code != http.StatusBadRequest {
		t.Fatalf("bad PATCH /me status = %d, want 400, body = %s", badPatch.Code, badPatch.Body.String())
	}
	if got := mem.User(u.ID); got.DisplayName != "alice" || got.Bio != "" {
		t.Fatalf("profile partially updated on failed password check: %+v", got)
	}

	// Correct currentPassword updates profile + password atomically and revokes cookie2.
	goodPatch := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me", map[string]any{
		"displayName":     "Alice Updated",
		"bio":             "CP trainer",
		"currentPassword": "old-password-1",
		"newPassword":     "new-password-2",
	}, []*http.Cookie{cookie1})
	if goodPatch.Code != http.StatusOK {
		t.Fatalf("good PATCH /me status = %d, want 200, body = %s", goodPatch.Code, goodPatch.Body.String())
	}

	if me1 := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{cookie1}); me1.Code != http.StatusOK {
		t.Fatalf("current session cookie1 rejected after password change: %d", me1.Code)
	}
	if me2 := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{cookie2}); me2.Code != http.StatusUnauthorized {
		t.Fatalf("other session cookie2 status = %d, want 401 after password change", me2.Code)
	}

	// Old password fails, new password succeeds.
	oldLogin := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"username": "alice",
		"password": "old-password-1",
	}, nil)
	if oldLogin.Code != http.StatusUnauthorized {
		t.Fatalf("old password login status = %d, want 401", oldLogin.Code)
	}
	cookie3 := loginAndGetCookie(t, handler, "alice", "new-password-2")

	// Explicit revoke-others keeps cookie3 and revokes cookie1.
	revoke := doJSONRequest(t, handler, http.MethodPost, "/api/v1/me/sessions/revoke-others", nil, []*http.Cookie{cookie3})
	if revoke.Code != http.StatusNoContent {
		t.Fatalf("revoke-others status = %d, want 204", revoke.Code)
	}
	if me1 := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{cookie1}); me1.Code != http.StatusUnauthorized {
		t.Fatalf("cookie1 after revoke-others status = %d, want 401", me1.Code)
	}
	if me3 := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{cookie3}); me3.Code != http.StatusOK {
		t.Fatalf("cookie3 after revoke-others status = %d, want 200", me3.Code)
	}
}

func TestCSRFRejectsCrossSiteStateChanges(t *testing.T) {
	mem := storetest.NewMemory()
	mem.AddUser("alice", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	handler := newAuthTestServer(mem, 0)
	cookie := loginAndGetCookie(t, handler, "alice", "password123")

	badOrigin := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me",
		map[string]any{"bio": "csrf"},
		[]*http.Cookie{cookie},
		[2]string{"Origin", "https://evil.example"},
	)
	if badOrigin.Code != http.StatusForbidden {
		t.Fatalf("cross-origin status = %d, want 403", badOrigin.Code)
	}

	badFetchSite := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me",
		map[string]any{"bio": "csrf"},
		[]*http.Cookie{cookie},
		[2]string{"Sec-Fetch-Site", "cross-site"},
	)
	if badFetchSite.Code != http.StatusForbidden {
		t.Fatalf("cross-site Sec-Fetch-Site status = %d, want 403", badFetchSite.Code)
	}

	sameOrigin := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me",
		map[string]any{"bio": "ok"},
		[]*http.Cookie{cookie},
		[2]string{"Origin", "http://oj.local"},
		[2]string{"Sec-Fetch-Site", "same-origin"},
	)
	if sameOrigin.Code != http.StatusOK {
		t.Fatalf("same-origin PATCH /me status = %d, want 200", sameOrigin.Code)
	}

	// Public auth endpoints also reject cross-site browser requests.
	loginCSRF := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/login",
		map[string]string{"username": "alice", "password": "password123"},
		nil,
		[2]string{"Origin", "https://evil.example"},
	)
	if loginCSRF.Code != http.StatusForbidden {
		t.Fatalf("cross-origin login status = %d, want 403", loginCSRF.Code)
	}
}

func TestAdminEndpointsRequireAdminRole(t *testing.T) {
	mem := storetest.NewMemory()
	mem.AddUser("regular", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	mem.AddUser("setter", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser, auth.RoleProblemSetter)
	handler := newAuthTestServer(mem, 0)

	for _, username := range []string{"regular", "setter"} {
		cookie := loginAndGetCookie(t, handler, username, "password123")
		for _, endpoint := range [][2]string{
			{http.MethodGet, "/api/v1/admin/invitations"},
			{http.MethodPost, "/api/v1/admin/invitations"},
			{http.MethodPatch, "/api/v1/admin/invitations/" + uuid.NewString()},
			{http.MethodGet, "/api/v1/admin/users"},
			{http.MethodPatch, "/api/v1/admin/users/" + uuid.NewString()},
		} {
			var body any
			if endpoint[0] != http.MethodGet {
				body = map[string]any{}
			}
			rec := doJSONRequest(t, handler, endpoint[0], endpoint[1], body, []*http.Cookie{cookie})
			if rec.Code != http.StatusForbidden {
				t.Errorf("%s %s as %s status = %d, want 403", endpoint[0], endpoint[1], username, rec.Code)
			}
		}
	}
}

func TestAdminInvitationsLifecyclePreservesDisabledState(t *testing.T) {
	mem := storetest.NewMemory()
	mem.AddUser("admin", mustHash(t, "adminpass123"), auth.StatusActive, auth.RoleAdmin)
	handler := newAuthTestServer(mem, 0)
	adminCookie := loginAndGetCookie(t, handler, "admin", "adminpass123")

	createRec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/invitations", map[string]any{
		"note":    "fall training",
		"maxUses": 5,
	}, []*http.Cookie{adminCookie})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create invitation status = %d, want 201, body = %s", createRec.Code, createRec.Body.String())
	}
	var created invitationResponse
	if err := json.NewDecoder(createRec.Body).Decode(&created); err != nil {
		t.Fatal(err)
	}
	if len(created.Code) != 12 {
		t.Errorf("generated code = %q, want 12 chars", created.Code)
	}

	// Disable the invitation.
	disableRec := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/admin/invitations/"+created.ID.String(), map[string]any{
		"disabled": true,
	}, []*http.Cookie{adminCookie})
	if disableRec.Code != http.StatusOK {
		t.Fatalf("disable invitation status = %d, want 200", disableRec.Code)
	}
	var disabled invitationResponse
	if err := json.NewDecoder(disableRec.Body).Decode(&disabled); err != nil {
		t.Fatal(err)
	}
	if disabled.DisabledAt == nil {
		t.Fatal("disabledAt is nil after disabled=true")
	}

	// Patch maxUses/note WITHOUT disabled: disabledAt must stay non-nil!
	patchRec := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/admin/invitations/"+created.ID.String(), map[string]any{
		"maxUses": 20,
		"note":    "updated note",
	}, []*http.Cookie{adminCookie})
	if patchRec.Code != http.StatusOK {
		t.Fatalf("patch invitation status = %d, want 200", patchRec.Code)
	}
	var patched invitationResponse
	if err := json.NewDecoder(patchRec.Body).Decode(&patched); err != nil {
		t.Fatal(err)
	}
	if patched.MaxUses != 20 || patched.Note != "updated note" {
		t.Errorf("patched fields = %+v", patched)
	}
	if patched.DisabledAt == nil || !patched.DisabledAt.Equal(*disabled.DisabledAt) {
		t.Fatalf("disabledAt changed from %v to %v when disabled was omitted", disabled.DisabledAt, patched.DisabledAt)
	}

	// Explicit disabled=false re-enables the invitation.
	enableRec := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/admin/invitations/"+created.ID.String(), map[string]any{
		"disabled": false,
	}, []*http.Cookie{adminCookie})
	if enableRec.Code != http.StatusOK {
		t.Fatalf("enable invitation status = %d, want 200", enableRec.Code)
	}
	var enabled invitationResponse
	if err := json.NewDecoder(enableRec.Body).Decode(&enabled); err != nil {
		t.Fatal(err)
	}
	if enabled.DisabledAt != nil {
		t.Fatalf("disabledAt = %v, want nil after disabled=false", enabled.DisabledAt)
	}

	listRec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/admin/invitations", nil, []*http.Cookie{adminCookie})
	if listRec.Code != http.StatusOK {
		t.Fatalf("list invitations status = %d, want 200", listRec.Code)
	}
}

type lastAdminErrorStore struct {
	*storetest.Memory
}

func (s *lastAdminErrorStore) AdminUpdateUser(ctx context.Context, params store.AdminUpdateUserParams) (store.User, error) {
	return store.User{}, store.ErrLastAdmin
}

func TestAdminUsersSelfLockoutProtectionAndSessionRevocation(t *testing.T) {
	mem := storetest.NewMemory()
	adminUser := mem.AddUser("admin", mustHash(t, "adminpass123"), auth.StatusActive, auth.RoleAdmin)
	targetUser := mem.AddUser("student", mustHash(t, "studentpass1"), auth.StatusActive, auth.RoleUser)
	handler := newAuthTestServer(mem, 0)

	adminCookie := loginAndGetCookie(t, handler, "admin", "adminpass123")
	studentCookie := loginAndGetCookie(t, handler, "student", "studentpass1")

	// List users returns both.
	listRec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/admin/users", nil, []*http.Cookie{adminCookie})
	if listRec.Code != http.StatusOK {
		t.Fatalf("list users status = %d, want 200", listRec.Code)
	}

	// Admin cannot disable self.
	selfDisable := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/admin/users/"+adminUser.ID.String(), map[string]any{
		"status": "DISABLED",
	}, []*http.Cookie{adminCookie})
	if selfDisable.Code != http.StatusConflict || !strings.Contains(selfDisable.Body.String(), "cannot_modify_self") {
		t.Fatalf("self-disable = %d %s, want 409 cannot_modify_self", selfDisable.Code, selfDisable.Body.String())
	}

	// Admin cannot remove own admin role.
	selfDemote := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/admin/users/"+adminUser.ID.String(), map[string]any{
		"roles": []string{"user"},
	}, []*http.Cookie{adminCookie})
	if selfDemote.Code != http.StatusConflict || !strings.Contains(selfDemote.Body.String(), "cannot_modify_self") {
		t.Fatalf("self-demote = %d %s, want 409 cannot_modify_self", selfDemote.Code, selfDemote.Body.String())
	}

	// Store-level last-admin protection rejects dropping the sole active admin directly.
	if _, err := mem.AdminUpdateUser(context.Background(), store.AdminUpdateUserParams{
		ID:     adminUser.ID,
		Status: new("DISABLED"),
	}); !errors.Is(err, store.ErrLastAdmin) {
		t.Fatalf("direct last-admin disable err = %v, want ErrLastAdmin", err)
	}

	// Admin can grant problem_setter (and duplicate roles are deduplicated) and disable student.
	updateStudent := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/admin/users/"+targetUser.ID.String(), map[string]any{
		"status": "DISABLED",
		"roles":  []string{"user", "problem_setter", "user"},
	}, []*http.Cookie{adminCookie})
	if updateStudent.Code != http.StatusOK {
		t.Fatalf("update student status = %d, body = %s", updateStudent.Code, updateStudent.Body.String())
	}
	var updated adminUserResponse
	if err := json.NewDecoder(updateStudent.Body).Decode(&updated); err != nil {
		t.Fatal(err)
	}
	if updated.Status != "DISABLED" || len(updated.Roles) != 2 {
		t.Fatalf("updated student = %+v", updated)
	}

	// Disabling student must immediately invalidate their active session.
	studentMe := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{studentCookie})
	if studentMe.Code != http.StatusUnauthorized {
		t.Fatalf("disabled student /me status = %d, want 401", studentMe.Code)
	}
	if mem.ActiveSessionCount(targetUser.ID) != 0 {
		t.Fatalf("active sessions for disabled student = %d, want 0", mem.ActiveSessionCount(targetUser.ID))
	}

	// HTTP handler maps store.ErrLastAdmin to 409 last_admin.
	lastAdminHandler := newAuthTestServer(&lastAdminErrorStore{Memory: mem}, 0)
	lastAdminRec := doJSONRequest(t, lastAdminHandler, http.MethodPatch, "/api/v1/admin/users/"+targetUser.ID.String(), map[string]any{
		"roles": []string{"user"},
	}, []*http.Cookie{adminCookie})
	if lastAdminRec.Code != http.StatusConflict || !strings.Contains(lastAdminRec.Body.String(), "last_admin") {
		t.Fatalf("last-admin response = %d %s, want 409 last_admin", lastAdminRec.Code, lastAdminRec.Body.String())
	}

	// User profile endpoint normalizes case, hides disabled accounts, and omits secrets.
	profileRec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/users/Admin/profile", nil, []*http.Cookie{adminCookie})
	if profileRec.Code != http.StatusOK {
		t.Fatalf("profile status = %d, want 200", profileRec.Code)
	}
	if strings.Contains(profileRec.Body.String(), "passwordHash") {
		t.Fatal("profile response leaked passwordHash")
	}
	disabledProfile := doJSONRequest(t, handler, http.MethodGet, "/api/v1/users/student/profile", nil, []*http.Cookie{adminCookie})
	if disabledProfile.Code != http.StatusNotFound {
		t.Fatalf("disabled profile status = %d, want 404", disabledProfile.Code)
	}
	if unknownProfile := doJSONRequest(t, handler, http.MethodGet, "/api/v1/users/missing_user/profile", nil, []*http.Cookie{adminCookie}); unknownProfile.Code != http.StatusNotFound {
		t.Fatalf("missing profile status = %d, want 404", unknownProfile.Code)
	}

	// Admin submission scope=all requires admin role and succeeds for admin.
	nonAdmin := mem.AddUser("viewer", mustHash(t, "viewerpass1"), auth.StatusActive, auth.RoleUser)
	viewerCookie := loginAndGetCookie(t, handler, nonAdmin.Username, "viewerpass1")
	if rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/submissions?scope=all", nil, []*http.Cookie{viewerCookie}); rec.Code != http.StatusForbidden {
		t.Fatalf("non-admin scope=all status = %d, want 403", rec.Code)
	}
	if rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/submissions?scope=all", nil, []*http.Cookie{adminCookie}); rec.Code != http.StatusOK {
		t.Fatalf("admin scope=all status = %d, want 200", rec.Code)
	}

	// Session renewal refreshes cookie when nearing expiry.
	sess, err := mem.GetSessionByTokenHash(context.Background(), session.Hash(adminCookie.Value))
	if err != nil {
		t.Fatal(err)
	}
	mem.SetSessionExpiry(sess.ID, time.Now().Add(24*time.Hour))
	renewRec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, []*http.Cookie{adminCookie})
	if renewRec.Code != http.StatusOK {
		t.Fatalf("GET /me renewal status = %d, want 200", renewRec.Code)
	}
	if len(renewRec.Result().Cookies()) == 0 {
		t.Fatal("expected refreshed session cookie on near-expiry request")
	}

	// Sanitization strips XSS vectors from displayName, bio, and invitation notes.
	xssProfile := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me", map[string]any{
		"displayName": `Admin <script>alert(1)</script> On`,
		"bio":         "<img src=x onerror=\"alert(1)\">Safe bio\n[x](javascript:alert(2))",
	}, []*http.Cookie{adminCookie})
	if xssProfile.Code != http.StatusOK {
		t.Fatalf("xss profile update status = %d, body = %s", xssProfile.Code, xssProfile.Body.String())
	}
	adminStored := mem.User(adminUser.ID)
	if strings.Contains(adminStored.DisplayName, "<script") || strings.Contains(adminStored.Bio, "onerror") || strings.Contains(adminStored.Bio, "javascript:") {
		t.Fatalf("profile fields were not sanitized: displayName=%q bio=%q", adminStored.DisplayName, adminStored.Bio)
	}

	xssInvite := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/invitations", map[string]any{
		"note":    `Class <script>alert(1)</script> javascript:evil`,
		"maxUses": 1,
	}, []*http.Cookie{adminCookie})
	if xssInvite.Code != http.StatusCreated {
		t.Fatalf("xss invite create status = %d, body = %s", xssInvite.Code, xssInvite.Body.String())
	}
	var createdInv invitationResponse
	if err := json.NewDecoder(xssInvite.Body).Decode(&createdInv); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(createdInv.Note, "<script") || strings.Contains(strings.ToLower(createdInv.Note), "javascript:") {
		t.Fatalf("invitation note was not sanitized: %q", createdInv.Note)
	}
}

func TestProfileAvatar(t *testing.T) {
	mem := storetest.NewMemory()
	u := mem.AddUser("alice", mustHash(t, "old-password-1"), auth.StatusActive, auth.RoleUser)
	mem.AddUser("bob", mustHash(t, "visitor-password"), auth.StatusActive, auth.RoleUser)
	handler := newAuthTestServer(mem, 0)
	cookies := []*http.Cookie{loginAndGetCookie(t, handler, "alice", "old-password-1")}
	for _, id := range []int{1, 20, -1, 21, 0} {
		old := mem.User(u.ID).AvatarID
		res := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me", map[string]any{"avatarId": id}, cookies)
		if id < 0 || id > 20 {
			if res.Code != 400 || mem.User(u.ID).AvatarID != old {
				t.Fatalf("accepted invalid avatar %d", id)
			}
			continue
		}
		if res.Code != 200 || int(mem.User(u.ID).AvatarID) != id {
			t.Fatalf("avatar update %d: %s", id, res.Body.String())
		}
		if id == 20 {
			if res := doJSONRequest(t, handler, http.MethodPatch, "/api/v1/me", map[string]any{"bio": "hello"}, cookies); res.Code != http.StatusOK {
				t.Fatalf("bio patch failed: %d", res.Code)
			}
			fresh := loginAndGetCookie(t, handler, "alice", "old-password-1")
			visitor := loginAndGetCookie(t, handler, "bob", "visitor-password")
			for path, cookie := range map[string]*http.Cookie{"/api/v1/me": fresh, "/api/v1/users/alice/profile": visitor} {
				got := doJSONRequest(t, handler, http.MethodGet, path, nil, []*http.Cookie{cookie})
				if got.Code != 200 || !strings.Contains(got.Body.String(), `"avatarId":20`) {
					t.Errorf("avatar missing at %s", path)
				}
			}
		}
	}
}
