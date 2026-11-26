package httpserver

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
	"github.com/awdec/modern-oj/internal/redisclient"
)

func TestAdminRejudgeRBACQueueOverviewAndCheckerValidation(t *testing.T) {
	srv, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer srv.Close()

	redisClient, err := redisclient.New(srv.URL())
	if err != nil {
		t.Fatalf("new redis client: %v", err)
	}

	mem := storetest.NewMemory()
	mem.AddUser("student", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	mem.AddUser("setter", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser, auth.RoleProblemSetter)

	handler := NewServer(Options{
		Store:    mem,
		Redis:    redisClient,
		Sessions: session.New(false),
	}).Handler()

	studentCookie := loginAndGetCookie(t, handler, "student", "password123")
	setterCookie := loginAndGetCookie(t, handler, "setter", "password123")

	for _, tc := range []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/v1/admin/rejudge-batches"},
		{http.MethodGet, "/api/v1/admin/system/queue-overview"},
		{http.MethodPost, "/api/v1/admin/problems/1/rejudge"},
		{http.MethodPost, "/api/v1/admin/submissions/" + uuid.NewString() + "/rejudge"},
		{http.MethodPost, "/api/v1/admin/submissions/" + uuid.NewString() + "/cancel"},
		{http.MethodGet, "/api/v1/admin/submissions/" + uuid.NewString() + "/attempts"},
	} {
		var body any
		if tc.method != http.MethodGet {
			body = map[string]any{}
		}
		if rec := doJSONRequest(t, handler, tc.method, tc.path, body, []*http.Cookie{studentCookie}); rec.Code != http.StatusForbidden {
			t.Fatalf("%s %s as student = %d, want 403 (body=%s)", tc.method, tc.path, rec.Code, rec.Body.String())
		}
	}

	createResp := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems", map[string]any{
		"code":          "P2001",
		"slug":          "float-sum",
		"title":         "浮点求和",
		"difficulty":    "easy",
		"tags":          []string{"数学"},
		"statementMd":   "## 描述\n输出 $a+b$",
		"timeLimitMs":   1000,
		"memoryLimitMb": 256,
	}, []*http.Cookie{setterCookie})
	if createResp.Code != http.StatusCreated {
		t.Fatalf("create problem = %d: %s", createResp.Code, createResp.Body.String())
	}

	uploadResp := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems/1/testsets", map[string]any{
		"cases": []map[string]any{
			{"input": "0.1 0.2\n", "output": "0.3\n", "isSample": true},
		},
		"checkerType":   "float_eps",
		"checkerConfig": map[string]any{"absEps": 1e-5, "relEps": 1e-6},
	}, []*http.Cookie{setterCookie})
	if uploadResp.Code != http.StatusCreated {
		t.Fatalf("upload float_eps cases = %d: %s", uploadResp.Code, uploadResp.Body.String())
	}
	if !strings.Contains(uploadResp.Body.String(), `"checkerType":"float_eps"`) {
		t.Fatalf("expected checkerType float_eps in response: %s", uploadResp.Body.String())
	}

	badUpload := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems/1/testsets", map[string]any{
		"cases": []map[string]any{
			{"input": "0.1 0.2\n", "output": "0.3\n", "isSample": true},
		},
		"checkerType":   "float_eps",
		"checkerConfig": map[string]any{"absEps": 5.0, "relEps": 0.0},
	}, []*http.Cookie{setterCookie})
	if badUpload.Code != http.StatusBadRequest {
		t.Fatalf("bad float_eps = %d, want 400", badUpload.Code)
	}

	var ts struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(uploadResp.Body.Bytes(), &ts); err != nil {
		t.Fatalf("decode upload response: %v", err)
	}

	actResp := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems/1/activate-testset", map[string]any{
		"testsetId": ts.ID,
	}, []*http.Cookie{setterCookie})
	if actResp.Code != http.StatusOK {
		t.Fatalf("activate testset = %d: %s", actResp.Code, actResp.Body.String())
	}

	rejudgeResp := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems/1/rejudge", nil, []*http.Cookie{setterCookie})
	if rejudgeResp.Code != http.StatusAccepted {
		t.Fatalf("rejudge problem = %d: %s", rejudgeResp.Code, rejudgeResp.Body.String())
	}

	overviewResp := doJSONRequest(t, handler, http.MethodGet, "/api/v1/admin/system/queue-overview", nil, []*http.Cookie{setterCookie})
	if overviewResp.Code != http.StatusOK {
		t.Fatalf("queue overview = %d: %s", overviewResp.Code, overviewResp.Body.String())
	}
	if !strings.Contains(overviewResp.Body.String(), `"redisAvailable":true`) {
		t.Fatalf("expected redisAvailable true in overview: %s", overviewResp.Body.String())
	}

	actions := mem.AuditActions()
	if !slices.Contains(actions, "admin.problem_rejudged") {
		t.Fatalf("audit actions %v missing admin.problem_rejudged", actions)
	}
}
