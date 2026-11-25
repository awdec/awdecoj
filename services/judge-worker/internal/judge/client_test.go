package judge

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRunSendsRequestAndDecodesResults(t *testing.T) {
	var captured Request
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/run" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer secret" {
			t.Errorf("authorization header = %q", r.Header.Get("Authorization"))
		}
		if err := json.NewDecoder(r.Body).Decode(&captured); err != nil {
			t.Errorf("decode request: %v", err)
		}
		_, _ = w.Write([]byte(`[{"status":"Accepted","exitStatus":0,"time":1000000,"memory":1024,"files":{"stdout":"3\n"}}]`))
	}))
	defer server.Close()

	client := New(server.URL, "secret")
	results, err := client.Run(context.Background(), Request{Cmd: []Cmd{{Args: []string{"a"}}}})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if len(captured.Cmd) != 1 || captured.Cmd[0].Args[0] != "a" {
		t.Errorf("captured request = %+v", captured)
	}
	if len(results) != 1 || results[0].Status != StatusAccepted || results[0].Files["stdout"] != "3\n" {
		t.Errorf("results = %+v", results)
	}
}

func TestRunReturnsHTTPError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "bad request", http.StatusBadRequest)
	}))
	defer server.Close()

	client := New(server.URL, "")
	_, err := client.Run(context.Background(), Request{Cmd: []Cmd{{Args: []string{"a"}}}})
	if err == nil || !strings.Contains(err.Error(), "HTTP 400") {
		t.Fatalf("error = %v, want HTTP 400", err)
	}
}

func TestDeleteFile(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodDelete || r.URL.Path != "/file/abc" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	if err := New(server.URL, "").DeleteFile(context.Background(), "abc"); err != nil {
		t.Fatalf("delete file: %v", err)
	}
}

func TestVersion(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"buildVersion":"v1.14.1","goVersion":"go1.27","os":"linux","platform":"amd64"}`))
	}))
	defer server.Close()

	info, err := New(server.URL, "").Version(context.Background())
	if err != nil {
		t.Fatalf("version: %v", err)
	}
	if info.BuildVersion != "v1.14.1" || info.Platform != "amd64" {
		t.Errorf("version = %+v", info)
	}
}
