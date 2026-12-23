package main

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

type fakeCOS struct{ wide, broken bool }

func (f fakeCOS) RoundTrip(r *http.Request) (*http.Response, error) {
	code := 200
	auth := r.Header.Get("Authorization")
	if auth == "" || strings.Contains(auth, "Credential=judge/") && (r.Method == "PUT" || strings.Contains(r.URL.Path, "statement-images")) {
		code = 403
		if f.wide {
			code = 200
		}
		if f.broken {
			code = 500
		}
	}
	return &http.Response{StatusCode: code, Status: http.StatusText(code), Body: io.NopCloser(strings.NewReader(marker))}, nil
}
func TestPermissions(t *testing.T) {
	for _, role := range []string{"app", "judge"} {
		t.Setenv("OBJSTORE_S3_ACCESS_KEY_ID", role)
		t.Setenv("OBJSTORE_S3_SECRET_ACCESS_KEY", "test-only")
		t.Setenv("OBJSTORE_S3_BUCKET", "example-1234567890")
		for _, f := range []fakeCOS{{}, {wide: true}, {broken: true}} {
			err := check(role, "test", f)
			if (err != nil) != (f.wide || f.broken) {
				t.Fatalf("%s %+v: %v", role, f, err)
			}
		}
	}
}
