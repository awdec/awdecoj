package session

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHashIsStable(t *testing.T) {
	if Hash("token") != Hash("token") {
		t.Fatal("hash must be deterministic")
	}
	if Hash("token") == Hash("other") {
		t.Fatal("different tokens must not collide in this test")
	}
	if len(Hash("token")) != 64 {
		t.Fatalf("hash length = %d, want 64", len(Hash("token")))
	}
}

func TestEnsureIssuesSecureCookieAndStoresOnlyHash(t *testing.T) {
	manager := New(true)
	request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", nil)
	recorder := httptest.NewRecorder()

	hash, err := manager.Ensure(recorder, request)
	if err != nil {
		t.Fatalf("ensure session: %v", err)
	}

	response := recorder.Result()
	cookies := response.Cookies()
	if len(cookies) != 1 {
		t.Fatalf("cookies = %d, want 1", len(cookies))
	}
	cookie := cookies[0]
	if cookie.Name != CookieName {
		t.Errorf("cookie name = %q", cookie.Name)
	}
	if !cookie.HttpOnly {
		t.Error("cookie must be HttpOnly")
	}
	if !cookie.Secure {
		t.Error("cookie must be Secure when secure mode is enabled")
	}
	if cookie.SameSite != http.SameSiteLaxMode {
		t.Errorf("SameSite = %v, want Lax", cookie.SameSite)
	}
	if cookie.Value == "" {
		t.Fatal("cookie value must not be empty")
	}
	if hash == cookie.Value {
		t.Fatal("database hash must not equal the raw token")
	}
	if hash != Hash(cookie.Value) {
		t.Fatal("returned hash must match cookie token")
	}
}

func TestEnsureReusesValidCookie(t *testing.T) {
	manager := New(false)
	firstRequest := httptest.NewRequest(http.MethodPost, "/", nil)
	firstRecorder := httptest.NewRecorder()
	firstHash, err := manager.Ensure(firstRecorder, firstRequest)
	if err != nil {
		t.Fatalf("first ensure: %v", err)
	}

	cookie := firstRecorder.Result().Cookies()[0]
	secondRequest := httptest.NewRequest(http.MethodGet, "/", nil)
	secondRequest.AddCookie(cookie)
	secondRecorder := httptest.NewRecorder()

	secondHash, err := manager.Ensure(secondRecorder, secondRequest)
	if err != nil {
		t.Fatalf("second ensure: %v", err)
	}
	if secondHash != firstHash {
		t.Fatal("valid cookie must reuse the same session hash")
	}
	if len(secondRecorder.Result().Cookies()) != 0 {
		t.Error("valid cookie must not be reissued")
	}
}

func TestHashFromRequestRejectsMissingOrMalformedCookies(t *testing.T) {
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	if _, ok := HashFromRequest(request); ok {
		t.Fatal("missing cookie must not produce a hash")
	}

	request.AddCookie(&http.Cookie{Name: CookieName, Value: "short"})
	if _, ok := HashFromRequest(request); ok {
		t.Fatal("malformed cookie must not produce a hash")
	}
}

func TestDevSessionIsolation(t *testing.T) {
	t.Setenv("OJ_LOCAL_ENV", "dev")
	if Name() != "modern_oj_dev_session" {
		t.Fatal("dev must use an independent session")
	}
	t.Setenv("OJ_LOCAL_ENV", "stable")
	if Name() != CookieName {
		t.Fatal("stable must preserve the released cookie name")
	}
}
