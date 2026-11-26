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

func TestRunDecodesLargeJSONEscapedOutput(t *testing.T) {
	const outputSize = 12 << 20
	output := strings.Repeat("\x00", outputSize)
	payload, err := json.Marshal([]Result{{
		Status: StatusAccepted,
		Files:  map[string]string{"stdout": output},
	}})
	if err != nil {
		t.Fatalf("marshal response: %v", err)
	}
	if len(payload) <= 64<<20 {
		t.Fatalf("test response is %d bytes, want more than the old 64 MiB limit", len(payload))
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(payload)
	}))
	defer server.Close()

	results, err := New(server.URL, "").Run(context.Background(), Request{Cmd: []Cmd{{Args: []string{"a"}}}})
	if err != nil {
		t.Fatalf("run with large escaped output: %v", err)
	}
	if len(results) != 1 || len(results[0].Files["stdout"]) != outputSize {
		t.Fatalf("decoded stdout size = %d, want %d", len(results[0].Files["stdout"]), outputSize)
	}
}

func TestMaxResponseBytesCoversWorstCaseJSONEscaping(t *testing.T) {
	const maxCollectedBytes = (16 << 20) + (64 << 10)
	if maxResponseBytes < maxCollectedBytes*6 {
		t.Errorf("maxResponseBytes = %d, cannot hold %d collected bytes with worst-case JSON escaping", maxResponseBytes, maxCollectedBytes)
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

func TestConfig(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/config" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer secret" {
			t.Errorf("authorization header = %q", r.Header.Get("Authorization"))
		}
		_, _ = w.Write([]byte(`{"runnerConfig":{"cgroupControllers":["memory","pids"],"cgroupType":2,"seccomp":true,"memorySwapLimitEnabled":true}}`))
	}))
	defer server.Close()

	info, err := New(server.URL, "secret").Config(context.Background())
	if err != nil {
		t.Fatalf("config: %v", err)
	}
	if !info.RunnerConfig.Seccomp || info.RunnerConfig.CgroupType != 2 || len(info.RunnerConfig.CgroupControllers) != 2 {
		t.Errorf("config = %+v", info)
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
