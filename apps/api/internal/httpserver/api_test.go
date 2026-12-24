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
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/redisclient"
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
	submissionsList   store.ListSubmissionsResult
	submissionsErr    error
	listSubParams     store.ListSubmissionsParams
	createdSampleRun  store.SampleRun
	createSampleErr   error
	createSampleParam store.CreateSampleRunParams
	sampleRun         store.SampleRun
	sampleRunErr      error
	pingErr           error
	checkInStatus     store.DailyCheckInStatus
	checkInParams     store.CreateDailyCheckInParams
	checkInErr        error

	actor *store.User

	createSubmissionForUserParams store.CreateSubmissionForUserParams
	createSampleRunForUserParams  store.CreateSampleRunForUserParams
	listSubmissionsForUserParams  store.ListSubmissionsForUserParams
	getSubmissionForUserID        uuid.UUID
	getSubmissionForUserUserID    uuid.UUID
	getSampleRunForUserID         uuid.UUID
	getSampleRunForUserUserID     uuid.UUID
}

func (f *fakeStore) ListProblems(_ context.Context, params store.ListProblemsParams) (store.ListProblemsResult, error) {
	f.listParams = params
	return f.listResult, f.listErr
}

func (f *fakeStore) GetPublishedStatement(ctx context.Context, slug string) (string, error) {
	problem, err := f.GetProblem(ctx, slug)
	return problem.StatementMD, err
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

func (f *fakeStore) ListSubmissions(_ context.Context, params store.ListSubmissionsParams) (store.ListSubmissionsResult, error) {
	f.listSubParams = params
	return f.submissionsList, f.submissionsErr
}

func (f *fakeStore) CreateSampleRun(_ context.Context, params store.CreateSampleRunParams) (store.SampleRun, error) {
	f.createSampleParam = params
	return f.createdSampleRun, f.createSampleErr
}

func (f *fakeStore) GetSampleRun(_ context.Context, _ uuid.UUID, _ string) (store.SampleRun, error) {
	return f.sampleRun, f.sampleRunErr
}

func (f *fakeStore) Ping(_ context.Context) error {
	return f.pingErr
}

var testUser = store.User{
	ID:          uuid.MustParse("00000000-0000-0000-0000-000000000002"),
	Username:    "testuser",
	DisplayName: "Test User",
	Status:      "ACTIVE",
	Roles:       []string{"user"},
}

func newTestServer(t *testing.T, dataStore store.Store) http.Handler {
	t.Helper()
	return newTestServerWithOptions(t, Options{
		Store:             dataStore,
		SampleWaitTimeout: -1,
	})
}

func newTestServerWithOptions(t *testing.T, opts Options) http.Handler {
	t.Helper()
	if opts.Logger == nil {
		opts.Logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	if opts.Version == "" {
		opts.Version = "test-version"
	}
	if opts.Sessions == nil {
		opts.Sessions = session.New(false)
	}
	handler := New(opts)
	return injectTestSessionCookie(handler)
}

func injectTestSessionCookie(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := r.Cookie(session.CookieName); err != nil {
			token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{0x42}, 32))
			r.AddCookie(&http.Cookie{
				Name:  session.CookieName,
				Value: token,
			})
		}
		next.ServeHTTP(w, r)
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
			SolvedCount:      3,
			Tags:             []string{"入门", "数学"},
			TagCounts:        map[string]int{"入门": 5, "数学": 3},
			DifficultyCounts: map[string]int{"easy": 4, "medium": 2, "hard": 2},
		},
	}
	request := httptest.NewRequest(
		http.MethodGet,
		"/api/v1/problems?page=2&pageSize=6&q=plus&difficulty=easy&tag=数学&tag=入门&tag=数学",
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
	if fake.listParams.Query != "plus" || fake.listParams.Difficulty != "easy" || !slices.Equal(fake.listParams.Tags, []string{"数学", "入门"}) {
		t.Errorf("filter params = %+v", fake.listParams)
	}

	var body listProblemsResponse
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.Total != 8 || body.TotalPages != 2 || body.SolvedCount != 3 || body.Page != 2 || body.PageSize != 6 {
		t.Errorf("pagination response = %+v", body)
	}
	if len(body.Items) != 1 || body.Items[0].Code != "P1001" {
		t.Errorf("items = %+v", body.Items)
	}
	if !slices.Equal(body.AppliedTags, fake.listParams.Tags) {
		t.Errorf("applied tags = %v", body.AppliedTags)
	}
	if body.TagCounts["数学"] != 3 {
		t.Errorf("tag counts = %+v", body.TagCounts)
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
		"/api/v1/problems?tag=BFS&tag=" + strings.Repeat("a", 101),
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

	if fake.createSubmissionForUserParams.UserID != testUser.ID {
		t.Errorf("userID = %v, want %v", fake.createSubmissionForUserParams.UserID, testUser.ID)
	}
	if fake.createSubmissionForUserParams.SourceCode != "int main(){return 0;}" {
		t.Errorf("source = %q", fake.createSubmissionForUserParams.SourceCode)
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
			body:        `{"problemId":1,"language":"ruby","sourceCode":"x"}`,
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
		{
			name:        "trailing data exceeds request limit",
			contentType: "application/json",
			body:        `{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}` + strings.Repeat(" ", maxRequestBytes),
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
			Username:     testUser.Username,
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
		handler := New(Options{
			Logger:            slog.New(slog.NewTextHandler(io.Discard, nil)),
			Version:           "test-version",
			Store:             fake,
			Sessions:          session.New(false),
			SampleWaitTimeout: -1,
		})
		handler.ServeHTTP(recorder, request)
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", recorder.Code)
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
		if fake.getSubmissionForUserUserID != testUser.ID {
			t.Error("handler must query by authenticated user id")
		}
		if fake.getSubmissionForUserID != submissionID {
			t.Error("handler must query the requested submission id")
		}

		var response submissionResponse
		if err := json.NewDecoder(recorder.Body).Decode(&response); err != nil {
			t.Fatalf("decode response: %v", err)
		}
		if response.ID != submissionID || response.Problem.Slug != "a-plus-b" {
			t.Errorf("response = %+v", response)
		}
		if response.Username != testUser.Username {
			t.Errorf("response username = %q, want %q", response.Username, testUser.Username)
		}
		if recorder.Header().Get("Cache-Control") != "no-store" {
			t.Error("submission responses must not be cached")
		}
	})

	t.Run("admin reads detail by submission id", func(t *testing.T) {
		actor := testUser
		actor.Roles = []string{auth.RoleAdmin}
		adminFake := &fakeStore{actor: &actor, submission: fake.submission}
		request := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+submissionID.String(), nil)
		request.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
		recorder := httptest.NewRecorder()
		newTestServer(t, adminFake).ServeHTTP(recorder, request)

		if recorder.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
		}
		if adminFake.submissionID != submissionID || adminFake.getSubmissionForUserID != uuid.Nil {
			t.Error("admin detail must use the unscoped by-id store read")
		}
		var response submissionResponse
		if err := json.NewDecoder(recorder.Body).Decode(&response); err != nil {
			t.Fatalf("decode response: %v", err)
		}
		if response.Username != testUser.Username {
			t.Errorf("response username = %q, want %q", response.Username, testUser.Username)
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
	handler := newTestServerWithOptions(t, Options{
		Store:         fake,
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
	handler := newTestServerWithOptions(t, Options{
		Store:              fake,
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

	second := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	second.Header.Set("Content-Type", "application/json")
	second.RemoteAddr = "203.0.113.10:1234"
	secondRecorder := httptest.NewRecorder()
	handler.ServeHTTP(secondRecorder, second)
	if secondRecorder.Code != http.StatusTooManyRequests {
		t.Fatalf("second status = %d, want 429; first request must consume the new session quota", secondRecorder.Code)
	}
}

func TestSubmissionRateLimitIgnoresSpoofedForwardingHeaders(t *testing.T) {
	fake := &fakeStore{
		problemSummary:    store.ProblemSummary{ID: 1},
		createdSubmission: store.Submission{ID: uuid.New(), Status: "PENDING"},
	}
	handler := newTestServerWithOptions(t, Options{
		Store:         fake,
		SubmitIPLimit: 1,
	})
	body := `{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`

	for i, forwardedFor := range []string{"198.51.100.1", "198.51.100.2"} {
		request := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("X-Forwarded-For", forwardedFor)
		request.RemoteAddr = "203.0.113.20:1234"
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)

		want := http.StatusAccepted
		if i == 1 {
			want = http.StatusTooManyRequests
		}
		if recorder.Code != want {
			t.Fatalf("request %d status = %d, want %d; forwarding headers must not bypass the direct-peer limit", i+1, recorder.Code, want)
		}
	}
}

func TestPython3SubmissionAndSanitizedTestResults(t *testing.T) {
	t.Run("python3 submission accepted", func(t *testing.T) {
		fake := &fakeStore{
			problemSummary: store.ProblemSummary{ID: 1, Code: "P1001"},
			createdSubmission: store.Submission{
				ID:     uuid.New(),
				Status: "PENDING",
			},
		}
		req := httptest.NewRequest(
			http.MethodPost,
			"/api/v1/submissions",
			strings.NewReader(`{"problemId":1,"language":"python3","sourceCode":"print(1+2)\n"}`),
		)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		if rec.Code != http.StatusAccepted {
			t.Fatalf("status = %d, want 202; body=%s", rec.Code, rec.Body.String())
		}
		if fake.createSubmissionForUserParams.Language != "python3" {
			t.Errorf("stored language = %q, want python3", fake.createSubmissionForUserParams.Language)
		}
	})

	t.Run("submission detail exposes per-case metrics without hidden IO", func(t *testing.T) {
		submissionID := uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f")
		token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{3}, 32))
		verdictWA := "WA"
		envVer := "go-judge-v1.14.1/python3"
		fake := &fakeStore{
			submission: store.Submission{
				ID:              submissionID,
				ProblemID:       1,
				ProblemCode:     "P1001",
				ProblemSlug:     "a-plus-b",
				ProblemTitle:    "A + B Problem",
				Language:        "python3",
				SourceCode:      "print(0)",
				Status:          "FINISHED",
				Verdict:         &verdictWA,
				PassedCount:     int32PtrTest(1),
				TotalCount:      2,
				CurrentCase:     2,
				JudgeEnvVersion: &envVer,
				TestResults: []store.SubmissionTestResult{
					{Ordinal: 1, IsSample: true, Verdict: "WA", TimeMs: 8, MemoryKb: 4096},
					{Ordinal: 2, IsSample: false, Verdict: "AC", TimeMs: 9, MemoryKb: 4120},
				},
				CreatedAt: time.Date(2026, 11, 26, 1, 0, 0, 0, time.UTC),
			},
		}
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+submissionID.String(), nil)
		req.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
		}

		rawJSON := rec.Body.String()
		for _, forbidden := range []string{"inputText", "expectedOutput", "actualOutput", "input_text", "expected_output_text"} {
			if strings.Contains(rawJSON, forbidden) {
				t.Fatalf("submission response leaked forbidden field %q: %s", forbidden, rawJSON)
			}
		}

		var body submissionResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode response: %v", err)
		}
		if len(body.TestResults) != 2 || body.TestResults[0].Verdict != "WA" || body.TestResults[1].Verdict != "AC" {
			t.Fatalf("testResults = %+v", body.TestResults)
		}
	})
}

func TestListSubmissionsAndSampleRunIsolationAndRateLimit(t *testing.T) {
	token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{5}, 32))
	verdictAC := "AC"
	subID := uuid.MustParse("11111111-2222-3333-4444-555555555555")
	sampleID := uuid.MustParse("22222222-3333-4444-5555-666666666666")
	expectedOut := "3\n"

	fake := &fakeStore{
		problem: store.ProblemDetail{
			ProblemSummary: store.ProblemSummary{ID: 1, Code: "P1001", Slug: "a-plus-b", Title: "A + B"},
		},
		submissionsList: store.ListSubmissionsResult{
			Items: []store.SubmissionListItem{{
				ID:           subID,
				Username:     testUser.Username,
				ProblemID:    1,
				ProblemCode:  "P1001",
				ProblemSlug:  "a-plus-b",
				ProblemTitle: "A + B",
				Language:     "python3",
				Status:       "FINISHED",
				Verdict:      &verdictAC,
				PassedCount:  int32PtrTest(6),
				TotalCount:   6,
				CurrentCase:  6,
				CreatedAt:    time.Date(2026, 11, 26, 2, 0, 0, 0, time.UTC),
			}},
			Total: 1,
		},
		createdSampleRun: store.SampleRun{
			ID:        sampleID,
			ProblemID: 1,
			Language:  "python3",
			Status:    "PENDING",
			Cases:     []store.SampleCaseResult{},
			CreatedAt: time.Date(2026, 11, 26, 2, 0, 0, 0, time.UTC),
		},
		sampleRun: store.SampleRun{
			ID:        sampleID,
			ProblemID: 1,
			Language:  "python3",
			Status:    "FINISHED",
			Verdict:   &verdictAC,
			Cases: []store.SampleCaseResult{{
				Ordinal:        1,
				Input:          "1 2\n",
				ExpectedOutput: &expectedOut,
				ActualOutput:   "3\n",
				Verdict:        "AC",
				TimeMs:         3,
				MemoryKb:       2048,
			}},
			CreatedAt: time.Date(2026, 11, 26, 2, 0, 0, 0, time.UTC),
		},
	}

	t.Run("authenticated user gets own submission list", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions?problemSlug=a-plus-b&problemQuery=%20P1001%20&verdict=AC&language=python3&username=TESTUSER", nil)
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
		}
		if fake.listSubmissionsForUserParams.UserID != testUser.ID {
			t.Errorf("userID = %v, want %v", fake.listSubmissionsForUserParams.UserID, testUser.ID)
		}
		if fake.listSubmissionsForUserParams.ProblemSlug != "a-plus-b" || fake.listSubmissionsForUserParams.ProblemQuery != "P1001" || fake.listSubmissionsForUserParams.Verdict != "AC" || fake.listSubmissionsForUserParams.Language != "python3" {
			t.Errorf("listSubmissionsForUserParams = %+v", fake.listSubmissionsForUserParams)
		}
		if fake.listSubmissionsForUserParams.Username != testUser.Username {
			t.Errorf("username = %q, want normalized %q", fake.listSubmissionsForUserParams.Username, testUser.Username)
		}
		var body listSubmissionsResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if body.Total != 1 || len(body.Items) != 1 {
			t.Fatalf("expected one submission, got %+v", body)
		}
		if body.Items[0].Username != testUser.Username {
			t.Errorf("item username = %q, want %q", body.Items[0].Username, testUser.Username)
		}
	})

	t.Run("rejects overly long problemQuery", func(t *testing.T) {
		tooLong := strings.Repeat("a", 101)
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions?problemQuery="+tooLong, nil)
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want 400; body=%s", rec.Code, rec.Body.String())
		}
	})

	t.Run("admin filters all submissions by normalized username", func(t *testing.T) {
		actor := testUser
		actor.Roles = []string{auth.RoleAdmin}
		adminFake := &fakeStore{actor: &actor, submissionsList: fake.submissionsList}
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions?scope=all&username=TESTUSER", nil)
		rec := httptest.NewRecorder()
		newTestServer(t, adminFake).ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
		}
		if adminFake.listSubParams.Username != testUser.Username {
			t.Errorf("all-scope username = %q, want %q", adminFake.listSubParams.Username, testUser.Username)
		}
		if adminFake.listSubmissionsForUserParams.UserID != uuid.Nil {
			t.Error("admin all-scope search must not use the owner-scoped query")
		}
	})

	t.Run("username filter rejects values longer than 24 characters", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions?username="+strings.Repeat("x", 25), nil)
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want 400; body=%s", rec.Code, rec.Body.String())
		}
	})

	t.Run("run-samples rejects custom input larger than 4 KiB and enforces rate limit", func(t *testing.T) {
		handler := newTestServerWithOptions(t, Options{
			Store:              fake,
			SampleSessionLimit: 1,
			SampleWaitTimeout:  -1,
		})

		tooBig := `{"language":"python3","sourceCode":"print(1)","customInput":"` + strings.Repeat("x", 4097) + `"}`
		reqBig := httptest.NewRequest(http.MethodPost, "/api/v1/problems/a-plus-b/run-samples", strings.NewReader(tooBig))
		reqBig.Header.Set("Content-Type", "application/json")
		reqBig.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
		recBig := httptest.NewRecorder()
		handler.ServeHTTP(recBig, reqBig)
		if recBig.Code != http.StatusBadRequest {
			t.Fatalf("oversized custom input status = %d, want 400 (note: first call also consumed session quota)", recBig.Code)
		}

		reqLimited := httptest.NewRequest(
			http.MethodPost,
			"/api/v1/problems/a-plus-b/run-samples",
			strings.NewReader(`{"language":"python3","sourceCode":"print(1)"}`),
		)
		reqLimited.Header.Set("Content-Type", "application/json")
		reqLimited.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
		recLimited := httptest.NewRecorder()
		handler.ServeHTTP(recLimited, reqLimited)
		if recLimited.Code != http.StatusTooManyRequests {
			t.Fatalf("second sample run status = %d, want 429", recLimited.Code)
		}
	})

	t.Run("sample run requires authentication", func(t *testing.T) {
		reqNoCookie := httptest.NewRequest(http.MethodGet, "/api/v1/sample-runs/"+sampleID.String(), nil)
		recNoCookie := httptest.NewRecorder()
		handler := New(Options{
			Logger:            slog.New(slog.NewTextHandler(io.Discard, nil)),
			Version:           "test-version",
			Store:             fake,
			Sessions:          session.New(false),
			SampleWaitTimeout: -1,
		})
		handler.ServeHTTP(recNoCookie, reqNoCookie)
		if recNoCookie.Code != http.StatusUnauthorized {
			t.Fatalf("status without cookie = %d, want 401", recNoCookie.Code)
		}
	})
}

func TestMultiInstanceRedisSharedRateLimitAndSSEStream(t *testing.T) {
	miniRedis, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer miniRedis.Close()

	rc1, err := redisclient.New(miniRedis.URL())
	if err != nil {
		t.Fatalf("rc1: %v", err)
	}
	rc2, err := redisclient.New(miniRedis.URL())
	if err != nil {
		t.Fatalf("rc2: %v", err)
	}

	subID := uuid.MustParse("33333333-4444-5555-6666-777777777777")
	token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{8}, 32))

	fake := &fakeStore{
		problemSummary: store.ProblemSummary{ID: 1, Code: "P1001"},
		createdSubmission: store.Submission{
			ID:     subID,
			Status: "PENDING",
		},
		submission: store.Submission{
			ID:           subID,
			ProblemID:    1,
			ProblemCode:  "P1001",
			ProblemSlug:  "a-plus-b",
			ProblemTitle: "A + B",
			Language:     "cpp20",
			Status:       "PENDING",
			TotalCount:   6,
			CreatedAt:    time.Now().UTC(),
		},
	}

	apiInstance1 := injectTestSessionCookie(New(Options{
		Logger:             slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:            "test",
		Store:              fake,
		Redis:              rc1,
		Sessions:           session.New(false),
		SubmitSessionLimit: 1,
	}))
	apiInstance2 := injectTestSessionCookie(New(Options{
		Logger:             slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:            "test",
		Store:              fake,
		Redis:              rc2,
		Sessions:           session.New(false),
		SubmitSessionLimit: 1,
	}))

	body := `{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`
	req1 := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	req1.Header.Set("Content-Type", "application/json")
	req1.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
	rec1 := httptest.NewRecorder()
	apiInstance1.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusAccepted {
		t.Fatalf("instance 1 status = %d, want 202", rec1.Code)
	}

	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(body))
	req2.Header.Set("Content-Type", "application/json")
	req2.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
	rec2 := httptest.NewRecorder()
	apiInstance2.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("instance 2 status = %d, want 429 from shared Redis quota", rec2.Code)
	}

	// SSE request without cookie must return 401.
	reqUnauth := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+subID.String()+"/events", nil)
	recUnauth := httptest.NewRecorder()
	plainHandler := New(Options{
		Logger:   slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:  "test",
		Store:    fake,
		Redis:    rc1,
		Sessions: session.New(false),
	})
	plainHandler.ServeHTTP(recUnauth, reqUnauth)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated SSE status = %d, want 401", recUnauth.Code)
	}

	// Authenticated SSE receives COMPILING -> RUNNING -> FINISHED over Redis Pub/Sub.
	srv := httptest.NewServer(apiInstance1)
	defer srv.Close()

	sseReq, err := http.NewRequest(http.MethodGet, srv.URL+"/api/v1/submissions/"+subID.String()+"/events", nil)
	if err != nil {
		t.Fatalf("new SSE req: %v", err)
	}
	sseReq.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})

	go func() {
		time.Sleep(80 * time.Millisecond)
		verdictAC := "AC"
		_ = redisclient.PublishSubmissionEvent(context.Background(), rc2, redisclient.SubmissionEvent{
			SubmissionID: subID,
			Status:       "COMPILING",
			TotalCount:   6,
		})
		_ = redisclient.PublishSubmissionEvent(context.Background(), rc2, redisclient.SubmissionEvent{
			SubmissionID: subID,
			Status:       "RUNNING",
			CurrentCase:  3,
			TotalCount:   6,
		})
		_ = redisclient.PublishSubmissionEvent(context.Background(), rc2, redisclient.SubmissionEvent{
			SubmissionID: subID,
			Status:       "FINISHED",
			Verdict:      &verdictAC,
			PassedCount:  6,
			TotalCount:   6,
			CurrentCase:  6,
		})
	}()

	resp, err := srv.Client().Do(sseReq)
	if err != nil {
		t.Fatalf("SSE request error: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("SSE status = %d, want 200", resp.StatusCode)
	}
	streamBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read SSE body: %v", err)
	}
	streamText := string(streamBytes)
	for _, stage := range []string{`"status":"PENDING"`, `"status":"COMPILING"`, `"status":"RUNNING"`, `"status":"FINISHED"`} {
		if !strings.Contains(streamText, stage) {
			t.Errorf("SSE stream missing %s; stream=\n%s", stage, streamText)
		}
	}
}

func TestRequestIDHeaderAndInternalMetricsHandler(t *testing.T) {
	srvInstance := NewServer(Options{
		Logger:             slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:            "test",
		Store:              &fakeStore{},
		Sessions:           session.New(false),
		SubmitSessionLimit: 1,
	})

	req := httptest.NewRequest(http.MethodGet, "/api/v1/healthz", nil)
	rec := httptest.NewRecorder()
	srvInstance.Handler().ServeHTTP(rec, req)
	if rec.Header().Get("X-Request-ID") == "" {
		t.Fatal("expected X-Request-ID response header")
	}

	mRec := httptest.NewRecorder()
	srvInstance.MetricsHandler().ServeHTTP(mRec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if mRec.Code != http.StatusOK {
		t.Fatalf("metrics status = %d, want 200", mRec.Code)
	}
	metricsText := mRec.Body.String()
	// Verify quota 429 metrics start at 0 as well.
	for _, metricName := range []string{
		"modern_oj_api_http_requests_total 1",
		"modern_oj_api_submissions_created_total 0",
		`modern_oj_api_rate_limited_total{scope="submit_session"} 0`,
		`modern_oj_api_rate_limited_total{scope="submit_in_flight"} 0`,
		`modern_oj_api_rate_limited_total{scope="submit_daily_quota"} 0`,
	} {
		if !strings.Contains(metricsText, metricName) {
			t.Errorf("metrics missing %q:\n%s", metricName, metricsText)
		}
	}
}

func TestSubmissionInFlightAndDailyQuotaErrors(t *testing.T) {
	fixedNow := time.Date(2026, 11, 26, 23, 59, 0, 0, time.UTC)

	t.Run("in_flight_limit returns 429 with Retry-After", func(t *testing.T) {
		fake := &fakeStore{
			problemSummary: store.ProblemSummary{ID: 1, Code: "P1001"},
			createErr:      store.ErrInFlightLimitExceeded,
		}
		handler := newTestServerWithOptions(t, Options{
			Store:             fake,
			SubmitMaxInFlight: 3,
			SubmitDailyQuota:  200,
			Now:               func() time.Time { return fixedNow },
		})

		req := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(`{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusTooManyRequests {
			t.Fatalf("status = %d, want 429; body=%s", rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Retry-After") == "" {
			t.Fatal("expected Retry-After header")
		}
		var body errorEnvelope
		if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.Error.Code != "in_flight_limit" {
			t.Fatalf("error.code = %q, want in_flight_limit", body.Error.Code)
		}
		if fake.createSubmissionForUserParams.MaxInFlight != 3 || fake.createSubmissionForUserParams.DailyQuota != 200 {
			t.Fatalf("quota params = %+v", fake.createSubmissionForUserParams)
		}
	})

	t.Run("daily_quota_exceeded returns 429 with UTC midnight Retry-After", func(t *testing.T) {
		fake := &fakeStore{
			problemSummary: store.ProblemSummary{ID: 1, Code: "P1001"},
			createErr:      store.ErrDailyQuotaExceeded,
		}
		handler := newTestServerWithOptions(t, Options{
			Store:             fake,
			SubmitMaxInFlight: 3,
			SubmitDailyQuota:  200,
			Now:               func() time.Time { return fixedNow },
		})

		req := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(`{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusTooManyRequests {
			t.Fatalf("status = %d, want 429; body=%s", rec.Code, rec.Body.String())
		}
		if got := rec.Header().Get("Retry-After"); got != "60" {
			t.Fatalf("Retry-After = %q, want 60 seconds until UTC midnight", got)
		}
		var body errorEnvelope
		if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.Error.Code != "daily_quota_exceeded" {
			t.Fatalf("error.code = %q, want daily_quota_exceeded", body.Error.Code)
		}
	})
}

func TestSubmissionDailyQuotaByRole(t *testing.T) {
	cases := []struct {
		name      string
		roles     []string
		wantQuota int
	}{
		{name: "regular user", roles: []string{auth.RoleUser}, wantQuota: 200},
		{name: "problem setter", roles: []string{auth.RoleUser, auth.RoleProblemSetter}, wantQuota: 500},
		{name: "admin only", roles: []string{auth.RoleAdmin}, wantQuota: 2000},
		{name: "admin with setter role prefers admin quota", roles: []string{auth.RoleUser, auth.RoleProblemSetter, auth.RoleAdmin}, wantQuota: 2000},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			actor := testUser
			actor.Roles = tc.roles
			fake := &fakeStore{
				actor:             &actor,
				problemSummary:    store.ProblemSummary{ID: 1, Code: "P1001"},
				createdSubmission: store.Submission{ID: uuid.New(), Status: "QUEUED"},
			}
			handler := newTestServerWithOptions(t, Options{
				Store:                         fake,
				SubmitMaxInFlight:             3,
				SubmitDailyQuota:              200,
				SubmitDailyQuotaProblemSetter: 500,
				SubmitDailyQuotaAdmin:         2000,
			})

			req := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(`{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			if rec.Code != http.StatusAccepted {
				t.Fatalf("status = %d, want 202; body=%s", rec.Code, rec.Body.String())
			}
			if fake.createSubmissionForUserParams.DailyQuota != tc.wantQuota {
				t.Fatalf("DailyQuota = %d, want %d", fake.createSubmissionForUserParams.DailyQuota, tc.wantQuota)
			}
		})
	}
}

func TestProblemHiddenAtWrite(t *testing.T) {
	for _, tc := range []struct{ path, body string }{
		{"/api/v1/submissions", `{"problemId":1,"language":"python3","sourceCode":"print(1)"}`},
		{"/api/v1/problems/a-plus-b/run-samples", `{"language":"python3","sourceCode":"print(1)"}`},
	} {
		t.Run(tc.path, func(t *testing.T) {
			problem := store.ProblemSummary{ID: 1, Code: "P1001"}
			fake := &fakeStore{
				problemSummary: problem, problem: store.ProblemDetail{ProblemSummary: problem},
				createErr: store.ErrNotFound, createSampleErr: store.ErrNotFound,
			}
			req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			newTestServer(t, fake).ServeHTTP(rec, req)
			if fake.createSubmissionForUserParams.ProblemID != 1 && fake.createSampleRunForUserParams.ProblemID != 1 {
				t.Fatal("request never reached the write")
			}
			if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), `"not_found"`) {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func int32PtrTest(v int32) *int32 { return &v }
