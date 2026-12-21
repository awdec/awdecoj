// Package session issues and hashes opaque anonymous session cookies.
package session

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"os"
	"time"
)

const (
	CookieName = "modern_oj_session"
	// A base64url-encoded 32-byte token is always 43 characters.
	tokenLength = 43
	// MaxAge matches the server-side 30-day session lifetime.
	MaxAge = 30 * 24 * 60 * 60
)

type Manager struct {
	secure bool
	now    func() time.Time
}

func New(secure bool) *Manager {
	return &Manager{secure: secure, now: time.Now}
}

// Ensure returns the hash for the current session, issuing a new cookie when
// the request has no valid one. The raw token never reaches the database.
func (m *Manager) Ensure(w http.ResponseWriter, r *http.Request) (string, error) {
	if hash, ok := HashFromRequest(r); ok {
		return hash, nil
	}

	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		return "", err
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)

	http.SetCookie(w, &http.Cookie{
		Name:     Name(),
		Value:    token,
		Path:     "/",
		MaxAge:   MaxAge,
		Expires:  m.now().Add(MaxAge * time.Second),
		HttpOnly: true,
		Secure:   m.secure,
		SameSite: http.SameSiteLaxMode,
	})

	return Hash(token), nil
}

// HashFromRequest returns the hash for a valid session cookie, if present.
func HashFromRequest(r *http.Request) (string, bool) {
	cookie, err := r.Cookie(Name())
	if err != nil || !validToken(cookie.Value) {
		return "", false
	}
	return Hash(cookie.Value), true
}

// Hash returns the hex SHA-256 digest stored in the database.
func Hash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func validToken(token string) bool {
	if len(token) != tokenLength {
		return false
	}
	decoded, err := base64.RawURLEncoding.DecodeString(token)
	return err == nil && len(decoded) == 32
}

// Name separates local dev sessions from releases sharing the same browser host.
func Name() string {
	if os.Getenv("OJ_LOCAL_ENV") == "dev" {
		return "modern_oj_dev_session"
	}
	return CookieName
}
