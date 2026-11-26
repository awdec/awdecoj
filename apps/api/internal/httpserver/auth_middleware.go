package httpserver

import (
	"context"
	"net/http"
	"strings"

	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

type contextKey string

const (
	contextKeyUser    contextKey = "auth_user"
	contextKeySession contextKey = "auth_session"
)

// UserFromContext returns the authenticated user, if any.
func UserFromContext(ctx context.Context) (store.User, bool) {
	user, ok := ctx.Value(contextKeyUser).(store.User)
	return user, ok
}

// SessionFromContext returns the current session, if any.
func SessionFromContext(ctx context.Context) (store.Session, bool) {
	sess, ok := ctx.Value(contextKeySession).(store.Session)
	return sess, ok
}

// RequireAuth rejects unauthenticated requests with 401 and stores the user
// in the request context for downstream handlers.
func (s *Server) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := sessionTokenFromRequest(r)
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized", "authentication required")
			return
		}

		user, sess, renewed, err := s.authService.ValidateAndRenewSession(r.Context(), token)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized", "authentication required")
			return
		}
		if renewed {
			s.setSessionCookie(w, token)
		}

		ctx := context.WithValue(r.Context(), contextKeyUser, user)
		ctx = context.WithValue(ctx, contextKeySession, sess)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// RequireRole ensures the authenticated user has at least one of the roles.
func (s *Server) RequireRole(roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return s.RequireAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			user, _ := UserFromContext(r.Context())
			for _, role := range roles {
				if s.authService.HasRole(user, role) {
					next.ServeHTTP(w, r)
					return
				}
			}
			writeError(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		}))
	}
}

// CSRFProtect validates Origin/Sec-Fetch-Site on state-changing requests.
func CSRFProtect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			next.ServeHTTP(w, r)
			return
		}

		// Allow non-browser clients (e.g. CLI, integration tests) that do not
		// send Origin or Sec-Fetch-Site headers.
		origin := r.Header.Get("Origin")
		secFetchSite := r.Header.Get("Sec-Fetch-Site")
		if origin == "" && secFetchSite == "" {
			next.ServeHTTP(w, r)
			return
		}

		if secFetchSite != "" && secFetchSite != "same-origin" && secFetchSite != "same-site" {
			writeError(w, http.StatusForbidden, "csrf_rejected", "cross-site request rejected")
			return
		}

		if origin != "" {
			expected := "http://" + r.Host
			expectedTLS := "https://" + r.Host
			if origin != expected && origin != expectedTLS {
				writeError(w, http.StatusForbidden, "csrf_rejected", "cross-site request rejected")
				return
			}
		}

		next.ServeHTTP(w, r)
	})
}

func sessionTokenFromRequest(r *http.Request) (string, bool) {
	cookie, err := r.Cookie(session.CookieName)
	if err != nil || cookie.Value == "" {
		return "", false
	}
	return cookie.Value, true
}

func clientIPPrefix(r *http.Request) string {
	ip := clientIP(r)
	if idx := strings.LastIndex(ip, "."); idx > 0 {
		return ip[:idx] + ".0/24"
	}
	if idx := strings.LastIndex(ip, ":"); idx > 0 {
		return ip[:idx] + "::/64"
	}
	return ip
}
