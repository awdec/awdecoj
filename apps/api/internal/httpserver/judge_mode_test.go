package httpserver

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

func TestCreateSubmissionJudgeModeValidationAndBinding(t *testing.T) {
	for _, tc := range []struct {
		name      string
		body      string
		wantCode  int
		wantParam string
	}{
		{name: "default icpc when omitted", body: `{"problemId":1,"language":"cpp20","sourceCode":"int main(){}"}`, wantCode: http.StatusAccepted, wantParam: "icpc"},
		{name: "explicit ioi", body: `{"problemId":1,"language":"cpp20","judgeMode":"ioi","sourceCode":"int main(){}"}`, wantCode: http.StatusAccepted, wantParam: "ioi"},
		{name: "explicit icpc", body: `{"problemId":1,"language":"cpp20","judgeMode":"icpc","sourceCode":"int main(){}"}`, wantCode: http.StatusAccepted, wantParam: "icpc"},
		{name: "reject unknown mode", body: `{"problemId":1,"language":"cpp20","judgeMode":"oi","sourceCode":"int main(){}"}`, wantCode: http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeStore{
				problemSummary:    store.ProblemSummary{ID: 1, Slug: "a-plus-b", Code: "P1001"},
				createdSubmission: store.Submission{ID: uuid.New(), Status: "PENDING"},
			}
			req := httptest.NewRequest(http.MethodPost, "/api/v1/submissions", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			newTestServer(t, fake).ServeHTTP(rec, req)
			if rec.Code != tc.wantCode {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, tc.wantCode, rec.Body.String())
			}
			if tc.wantCode == http.StatusAccepted && fake.createSubmissionForUserParams.JudgeMode != tc.wantParam {
				t.Fatalf("store JudgeMode = %q, want %q", fake.createSubmissionForUserParams.JudgeMode, tc.wantParam)
			}
		})
	}
}

func TestGetSubmissionRespectsBoundMode(t *testing.T) {
	subID := uuid.New()
	wa := "WA"
	score := 33.33
	passed := int32(1)

	t.Run("ICPC only exposes status and hides passed count, score and test cases", func(t *testing.T) {
		fake := &fakeStore{
			submission: store.Submission{
				ID:          subID,
				ProblemID:   1,
				ProblemCode: "P1001",
				ProblemSlug: "a-plus-b",
				Status:      "FINISHED",
				Verdict:     &wa,
				JudgeMode:   "icpc",
				// 即便历史遗留行里存在数值，接口也必须屏蔽。
				PassedCount: &passed,
				Score:       &score,
				TestResults: []store.SubmissionTestResult{
					{Ordinal: 1, Verdict: "AC", TimeMs: 5, MemoryKb: 1024},
				},
			},
		}
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+subID.String(), nil)
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, body=%s", rec.Code, rec.Body.String())
		}
		var body submissionResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if body.JudgeMode != "icpc" || body.PassedCount != nil || body.Score != nil || len(body.TestResults) != 0 {
			t.Fatalf("ICPC response leaked details: %+v", body)
		}
	})

	t.Run("IOI exposes score and per-point results with its bound mode", func(t *testing.T) {
		fake := &fakeStore{
			submission: store.Submission{
				ID:          subID,
				ProblemID:   1,
				ProblemCode: "P1001",
				ProblemSlug: "a-plus-b",
				Status:      "FINISHED",
				Verdict:     &wa,
				JudgeMode:   "ioi",
				PassedCount: &passed,
				Score:       &score,
				TestResults: []store.SubmissionTestResult{
					{Ordinal: 1, Verdict: "AC", TimeMs: 5, MemoryKb: 1024},
					{Ordinal: 2, Verdict: "WA", TimeMs: 5, MemoryKb: 1024},
				},
			},
		}
		req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+subID.String(), nil)
		rec := httptest.NewRecorder()
		newTestServer(t, fake).ServeHTTP(rec, req)
		var body submissionResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if body.JudgeMode != "ioi" || body.Score == nil || *body.Score != 33.33 || body.PassedCount == nil || len(body.TestResults) != 2 {
			t.Fatalf("IOI response = %+v", body)
		}
	})
}

type profileModeStore struct {
	*storetest.Memory
	user        store.User
	statsModes  []string
	recentModes []string
}

func (s *profileModeStore) GetUserByUsername(_ context.Context, username string) (store.User, error) {
	if username != s.user.Username {
		return store.User{}, store.ErrNotFound
	}
	return s.user, nil
}

func (s *profileModeStore) GetUserProfileStats(_ context.Context, _ uuid.UUID, judgeMode string) (store.UserProfileStats, error) {
	s.statsModes = append(s.statsModes, judgeMode)
	return store.UserProfileStats{SolvedProblems: 1}, nil
}

func (s *profileModeStore) ListRecentSubmissionsForUser(_ context.Context, _ uuid.UUID, limit int, judgeMode string) ([]store.SubmissionListItem, error) {
	s.recentModes = append(s.recentModes, judgeMode)
	if limit != 10 {
		return nil, nil
	}
	return []store.SubmissionListItem{}, nil
}

func TestUserProfileFiltersByJudgeMode(t *testing.T) {
	mem := storetest.NewMemory()
	password := "mode-test-pass-1"
	hash, err := auth.HashPassword(password)
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}
	u := mem.AddUser("mode_tester", hash, auth.StatusActive, auth.RoleAdmin)
	fixture := &profileModeStore{Memory: mem, user: u}
	handler := New(Options{
		Store:             fixture,
		Sessions:          session.New(false),
		AuthIPLimit:       0,
		SampleWaitTimeout: -1,
	})
	cookie := loginAndGetCookie(t, handler, u.Username, password)

	for _, tc := range []struct {
		query    string
		wantCode int
	}{
		{query: "?judgeMode=ioi", wantCode: http.StatusOK},
		{query: "?judgeMode=icpc", wantCode: http.StatusOK},
		{query: "", wantCode: http.StatusOK},
		{query: "?judgeMode=oi", wantCode: http.StatusBadRequest},
	} {
		rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/users/mode_tester/profile"+tc.query, nil, []*http.Cookie{cookie})
		if rec.Code != tc.wantCode {
			t.Fatalf("query %s status = %d, want %d", tc.query, rec.Code, tc.wantCode)
		}
	}
	if len(fixture.statsModes) != 3 || fixture.statsModes[0] != "" || fixture.statsModes[1] != "" || fixture.statsModes[2] != "" {
		t.Fatalf("GetUserProfileStats must aggregate all judge modes, got modes = %v", fixture.statsModes)
	}
	if len(fixture.recentModes) != 3 || fixture.recentModes[0] != "ioi" || fixture.recentModes[1] != "icpc" || fixture.recentModes[2] != "" {
		t.Fatalf("ListRecentSubmissionsForUser modes = %v", fixture.recentModes)
	}
}
