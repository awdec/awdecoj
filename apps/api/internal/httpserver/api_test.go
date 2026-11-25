package httpserver

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

type fakeStore struct {
	listResult        store.ListProblemsResult
	listErr           error
	listParams        store.ListProblemsParams
	problem           store.ProblemDetail
	problemErr        error
	problemSummary    store.ProblemSummary
	problemSummaryErr error
	createdSubmission store.Submission
	createErr         error
	createParams      store.CreateSubmissionParams
	submission        store.Submission
	submissionErr     error
	submissionID      uuid.UUID
	submissionHash    string
	pingErr           error
}

func (f *fakeStore) ListProblems(_ context.Context, params store.ListProblemsParams) (store.ListProblemsResult, error) {
	f.listParams = params
	return f.listResult, f.listErr
}

func (f *fakeStore) GetProblem(_ context.Context, _ string) (store.ProblemDetail, error) {
	return f.problem, f.problemErr
}

func (f *fakeStore) GetProblemByID(_ context.Context, _ int64) (store.ProblemSummary, error) {
	return f.problemSummary, f.problemSummaryErr
}

func (f *fakeStore) CreateSubmission(_ context.Context, params store.CreateSubmissionParams) (store.Submission, error) {
	f.createParams = params
	return f.createdSubmission, f.createErr
}

func (f *fakeStore) GetSubmission(_ context.Context, id uuid.UUID, hash string) (store.Submission, error) {
	f.submissionID = id
	f.submissionHash = hash
	return f.submission, f.submissionErr
}

func (f *fakeStore) Ping(_ context.Context) error {
	return f.pingErr
}

func newTestServer(t *testing.T, dataStore store.Store) http.Handler {
	t.Helper()
	return New(Options{
		Logger:   slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:  "test-version",
		Store:    dataStore,
		Sessions: session.New(false),
	})
}

func TestListProblems(t *testing.T) {
	fake := &fakeStore{
		listResult: store.ListProblemsResult{
			Items: []store.ProblemSummary{{
				ID:            1,
				Code:          "P1001",
				Slug:          "a-plus-b",
				Title:         "A + B Problem",
				Difficulty:    "easy",
				Tags:          []string{"入门", "数学"},
				TimeLimitMs:   1000,
				MemoryLimitMb: 256,
				SampleCount:   1,
			}},
			Total:            8,
			Tags:             []string{"入门", "数学"},
			DifficultyCounts: map[string]int{"easy": 4, "medium": 2, "hard": 2},
		},
	}
	request := httptest.NewRequest(
		http.MethodGet,
		"/api/v1/problems?page=2&pageSize=6&q=plus&difficulty=easy&tag=数学",
		nil,
	)
	recorder := httptest.NewRecorder()

	newTestServer(t, fake).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
	}
	if fake.listParams.Page != 2 || fake.listParams.PageSize != 6 {
		t.Errorf("pagination params = %+v", fake.listParams)
	}
	if fake.listParams.Query != "plus" || fake.listParams.Difficulty != "easy" || fake.listParams.Tag != "数学" {
		t.Errorf("filter params = %+v", fake.listParams)
	}

	var body listProblemsResponse
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.Total != 8 || body.TotalPages != 2 || body.Page != 2 || body.PageSize != 6 {
		t.Errorf("pagination response = %+v", body)
	}
	if len(body.Items) != 1 || body.Items[0].Code != "P1001" {
		t.Errorf("items = %+v", body.Items)
	}
	if body.DifficultyCounts["hard"] != 2 {
		t.Errorf("difficulty counts = %+v", body.DifficultyCounts)
	}
}

func TestListProblemsRejectsInvalidFilters(t *testing.T) {
	cases := []string{
		"/api/v1/problems?page=0",
		"/api/v1/problems?pageSize=100",
		"/api/v1/problems?difficulty=impossible",
	}
	for _, target := range cases {
		t.Run(target, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, target, nil)
			recorder := httptest.NewRecorder()

			newTestServer(t, &fakeStore{}).ServeHTTP(recorder, request)

			if recorder.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body=%s", recorder.Code, recorder.Body.String())
			}
		})
	}
}

func TestGetProblemReturnsOnlyPublicSamples(t *testing.T) {
	fake := &fakeStore{
		problem: store.ProblemDetail{
			ProblemSummary: store.ProblemSummary{
				ID:            1,
				Code:          "P1001",
				Slug:          "a-plus-b",
				Title:         "A + B Problem",
				Difficulty:    "easy",
				Tags:          []string{"入门"},
				TimeLimitMs:   1000,
				MemoryLimitMb: 256,
			},
			StatementMD: "## 题目描述\n输出 a+b",
			Samples:     []store.Sample{{Input: "1 2\n", Output: "3\n"}},
		},
	}
	request := httptest.NewRequest(http.MethodGet, "/api/v1/problems/a-plus-b", nil)
	recorder := httptest.NewRecorder()

	newTestServer(t, fake).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
	}

	var body problemDetailResponse
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.Slug != "a-plus-b" || body.StatementMD == "" {
		t.Errorf("problem = %+v", body)
	}
	if len(body.Samples) != 1 || body.Samples[0].Output != "3\n" {
		t.Errorf("samples = %+v", body.Samples)
	}
}

func TestGetProblemNotFound(t *testing.T) {
	fake := &fakeStore{problemErr: store.ErrNotFound}
	request := httptest.NewRequest(http.MethodGet, "/api/v1/problems/missing", nil)
	recorder := httptest.NewRecorder()

	newTestServer(t, fake).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", recorder.Code)
	}
}

func TestCreateSubmission(t *testing.T) {
	submissionID := uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f")
	fake := &fakeStore{
		problemSummary: store.ProblemSummary{ID: 1, Code: "P1001"},
		createdSubmission: store.Submission{
			ID:         submissionID,
			Status:     "PENDING",
			TotalCount: 12,
			CreatedAt:  time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
		},
	}
	body := `{"problemId":1,"language":"cpp20","sourceCode":"int main(){return 0;}"}`
	request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json; charset=utf-8")
	recorder := httptest.NewRecorder()

	newTestServer(t, fake).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusAccepted {
		t.Fatalf("status = %d, want 202; body=%s", recorder.Code, recorder.Body.String())
	}
	if location := recorder.Header().Get("Location"); location != "/api/v1/submissions/"+submissionID.String() {
		t.Errorf("location = %q", location)
	}

	cookies := recorder.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("cookies = %d, want 1", len(cookies))
	}
	cookie := cookies[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode {
		t.Errorf("cookie attributes = %+v", cookie)
	}
	if len(cookie.Value) != 43 {
		t.Errorf("cookie token length = %d, want 43", len(cookie.Value))
	}
	if fake.createParams.SessionTokenHash != session.Hash(cookie.Value) {
		t.Error("store must receive only the session hash")
	}
	if fake.createParams.SessionTokenHash == cookie.Value {
		t.Error("store must not receive the raw session token")
	}
	if fake.createParams.SourceCode != "int main(){return 0;}" {
		t.Errorf("source = %q", fake.createParams.SourceCode)
	}

	var response createSubmissionResponse
	if err := json.NewDecoder(recorder.Body).Decode(&response); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if response.SubmissionID != submissionID || response.Status != "PENDING" {
		t.Errorf("response = %+v", response)
	}
}

func TestCreateSubmissionValidation(t *testing.T) {
	cases := []struct {
		name        string
		contentType string
		body        string
		wantStatus  int
	}{
		{
			name:        "missing content type",
			contentType: "",
			body:        `{"problemId":1,"language":"cpp20","sourceCode":"x"}`,
			wantStatus:  http.StatusUnsupportedMediaType,
		},
		{
			name:        "invalid language",
			contentType: "application/json",
			body:        `{"problemId":1,"language":"python","sourceCode":"x"}`,
			wantStatus:  http.StatusBadRequest,
		},
		{
			name:        "empty source",
			contentType: "application/json",
			body:        `{"problemId":1,"language":"cpp20","sourceCode":"   "}`,
			wantStatus:  http.StatusBadRequest,
		},
		{
			name:        "source too large",
			contentType: "application/json",
			body:        `{"problemId":1,"language":"cpp20","sourceCode":"` + strings.Repeat("a", maxSourceBytes+1) + `"}`,
			wantStatus:  http.StatusBadRequest,
		},
		{
			name:        "request too large",
			contentType: "application/json",
			body:        `{"problemId":1,"language":"cpp20","sourceCode":"` + strings.Repeat("a", maxRequestBytes) + `"}`,
			wantStatus:  http.StatusRequestEntityTooLarge,
		},
	}

	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(testCase.body))
			if testCase.contentType != "" {
				request.Header.Set("Content-Type", testCase.contentType)
			}
			recorder := httptest.NewRecorder()

			newTestServer(t, &fakeStore{}).ServeHTTP(recorder, request)

			if recorder.Code != testCase.wantStatus {
				t.Fatalf("status = %d, want %d; body=%s", recorder.Code, testCase.wantStatus, recorder.Body.String())
			}
		})
	}
}

func TestCreateSubmissionUnknownProblem(t *testing.T) {
	fake := &fakeStore{problemSummaryErr: store.ErrNotFound}
	body := `{"problemId":999,"language":"cpp20","sourceCode":"int main(){}"}`
	request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	newTestServer(t, fake).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", recorder.Code)
	}
}

func TestGetSubmissionRequiresOwnSession(t *testing.T) {
	submissionID := uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f")
	tokenBytes := bytes.Repeat([]byte{7}, 32)
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)
	fake := &fakeStore{
		submission: store.Submission{
			ID:           submissionID,
			ProblemID:    1,
			ProblemCode:  "P1001",
			ProblemSlug:  "a-plus-b",
			ProblemTitle: "A + B Problem",
			Language:     "cpp20",
			SourceCode:   "int main(){}",
			Status:       "PENDING",
			TotalCount:   12,
			CreatedAt:    time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
		},
	}

	t.Run("without cookie", func(t *testing.T) {
		request := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+submissionID.String(), nil)
		recorder := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(recorder, request)
		if recorder.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want 404", recorder.Code)
		}
	})

	t.Run("with cookie", func(t *testing.T) {
		request := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+submissionID.String(), nil)
		request.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
		recorder := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(recorder, request)

		if recorder.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
		}
		if fake.submissionHash != session.Hash(token) {
			t.Error("handler must query by session hash")
		}
		if fake.submissionID != submissionID {
			t.Error("handler must query the requested submission id")
		}

		var response submissionResponse
		if err := json.NewDecoder(recorder.Body).Decode(&response); err != nil {
			t.Fatalf("decode response: %v", err)
		}
		if response.ID != submissionID || response.Problem.Slug != "a-plus-b" {
			t.Errorf("response = %+v", response)
		}
		if recorder.Header().Get("Cache-Control") != "no-store" {
			t.Error("submission responses must not be cached")
		}
	})
}

func TestGetSubmissionMalformedID(t *testing.T) {
	request := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/not-a-uuid", nil)
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{1}, 32))})
	recorder := httptest.NewRecorder()

	newTestServer(t, &fakeStore{}).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", recorder.Code)
	}
}

func TestReady(t *testing.T) {
	request := httptest.NewRequest(http.MethodGet, "/api/v1/readyz", nil)
	recorder := httptest.NewRecorder()
	newTestServer(t, &fakeStore{}).ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}

	failing := &fakeStore{pingErr: errors.New("database down")}
	recorder = httptest.NewRecorder()
	newTestServer(t, failing).ServeHTTP(recorder, request)
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", recorder.Code)
	}
}

func TestSubmissionIPRateLimit(t *testing.T) {
	fake := &fakeStore{
		problemSummary: store.ProblemSummary{ID: 1},
		createdSubmission: store.Submission{
			ID:     uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f"),
			Status: "PENDING",
		},
	}
	handler := New(Options{
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:       "test-version",
		Store:         fake,
		Sessions:      session.New(false),
		SubmitIPLimit: 2,
	})
	body := `{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`

	for i := 0; i < 2; i++ {
		request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		request.RemoteAddr = "203.0.113.9:1234"
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		if recorder.Code != http.StatusAccepted {
			t.Fatalf("request %d status = %d, want 202", i+1, recorder.Code)
		}
	}

	request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.RemoteAddr = "203.0.113.9:1234"
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429; body=%s", recorder.Code, recorder.Body.String())
	}
	if recorder.Header().Get("Retry-After") == "" {
		t.Error("Retry-After header is required")
	}
}

func TestSubmissionSessionRateLimit(t *testing.T) {
	fake := &fakeStore{
		problemSummary: store.ProblemSummary{ID: 1},
		createdSubmission: store.Submission{
			ID:     uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f"),
			Status: "PENDING",
		},
	}
	handler := New(Options{
		Logger:             slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:            "test-version",
		Store:              fake,
		Sessions:           session.New(false),
		SubmitSessionLimit: 1,
	})
	body := `{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`

	first := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	first.Header.Set("Content-Type", "application/json")
	first.RemoteAddr = "203.0.113.10:1234"
	firstRecorder := httptest.NewRecorder()
	handler.ServeHTTP(firstRecorder, first)
	if firstRecorder.Code != http.StatusAccepted {
		t.Fatalf("first status = %d, want 202", firstRecorder.Code)
	}
	cookie := firstRecorder.Result().Cookies()[0]

	second := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	second.Header.Set("Content-Type", "application/json")
	second.RemoteAddr = "203.0.113.10:1234"
	second.AddCookie(cookie)
	secondRecorder := httptest.NewRecorder()
	handler.ServeHTTP(secondRecorder, second)
	if secondRecorder.Code != http.StatusAccepted {
		t.Fatalf("second status = %d, want 202", secondRecorder.Code)
	}

	third := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	third.Header.Set("Content-Type", "application/json")
	third.RemoteAddr = "203.0.113.10:1234"
	third.AddCookie(cookie)
	thirdRecorder := httptest.NewRecorder()
	handler.ServeHTTP(thirdRecorder, third)
	if thirdRecorder.Code != http.StatusTooManyRequests {
		t.Fatalf("third status = %d, want 429", thirdRecorder.Code)
	}
}
