package httpserver

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

func buildMultipartZIP(t *testing.T, files map[string]string, sampleOrdinals string) (*bytes.Buffer, string) {
	t.Helper()
	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)
	for name, content := range files {
		f, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("file", "cases.zip")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatal(err)
	}
	if sampleOrdinals != "" {
		if err := mw.WriteField("sampleOrdinals", sampleOrdinals); err != nil {
			t.Fatal(err)
		}
	}
	if err := mw.Close(); err != nil {
		t.Fatal(err)
	}
	return &body, mw.FormDataContentType()
}

func doMultipartRequest(
	t *testing.T,
	handler http.Handler,
	path string,
	body *bytes.Buffer,
	contentType string,
	cookies []*http.Cookie,
) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, path, body)
	req.Host = "oj.local"
	req.RemoteAddr = "203.0.113.10:12345"
	req.Header.Set("Content-Type", contentType)
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

func TestAdminProblemsRBAC(t *testing.T) {
	mem := storetest.NewMemory()
	mem.AddUser("student", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	mem.AddUser("setter", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser, auth.RoleProblemSetter)
	handler := newAuthTestServer(mem, 0)

	studentCookie := loginAndGetCookie(t, handler, "student", "password123")
	setterCookie := loginAndGetCookie(t, handler, "setter", "password123")

	endpoints := [][2]string{
		{http.MethodGet, "/api/v1/admin/problems"},
		{http.MethodPost, "/api/v1/admin/problems"},
		{http.MethodGet, "/api/v1/admin/problems/1"},
		{http.MethodPut, "/api/v1/admin/problems/1"},
		{http.MethodPost, "/api/v1/admin/problems/1/publish"},
		{http.MethodPost, "/api/v1/admin/problems/1/archive"},
		{http.MethodPost, "/api/v1/admin/problems/1/testsets"},
		{http.MethodPost, "/api/v1/admin/problems/1/activate-testset"},
		{http.MethodPost, "/api/v1/admin/problems/1/verify-solution"},
		{http.MethodGet, "/api/v1/admin/problems/1/verifications/" + uuid.NewString()},
		{http.MethodGet, "/api/v1/admin/tags"},
		{http.MethodPost, "/api/v1/admin/tags"},
	}
	for _, ep := range endpoints {
		var body any
		if ep[0] != http.MethodGet {
			body = map[string]any{}
		}
		if rec := doJSONRequest(t, handler, ep[0], ep[1], body, nil); rec.Code != http.StatusUnauthorized {
			t.Errorf("unauthenticated %s %s = %d, want 401", ep[0], ep[1], rec.Code)
		}
		if rec := doJSONRequest(t, handler, ep[0], ep[1], body, []*http.Cookie{studentCookie}); rec.Code != http.StatusForbidden {
			t.Errorf("student %s %s = %d, want 403", ep[0], ep[1], rec.Code)
		}
	}

	// problem_setter can access problem/tag admin endpoints, but NOT user/invitation admin endpoints.
	if rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/admin/problems", nil, []*http.Cookie{setterCookie}); rec.Code != http.StatusOK {
		t.Fatalf("setter GET /admin/problems = %d, want 200", rec.Code)
	}
	if rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/admin/tags", nil, []*http.Cookie{setterCookie}); rec.Code != http.StatusOK {
		t.Fatalf("setter GET /admin/tags = %d, want 200", rec.Code)
	}
	if rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/admin/users", nil, []*http.Cookie{setterCookie}); rec.Code != http.StatusForbidden {
		t.Fatalf("setter GET /admin/users = %d, want 403", rec.Code)
	}
}

func TestAdminProblemLifecycleVisibilityIsolationAndAudit(t *testing.T) {
	mem := storetest.NewMemory()
	mem.AddUser("setter", mustHash(t, "setterpass1"), auth.StatusActive, auth.RoleUser, auth.RoleProblemSetter)
	mem.AddUser("student", mustHash(t, "studentpass1"), auth.StatusActive, auth.RoleUser)
	handler := newAuthTestServer(mem, 0)

	setterCookie := loginAndGetCookie(t, handler, "setter", "setterpass1")
	studentCookie := loginAndGetCookie(t, handler, "student", "studentpass1")

	// 1. Create a DRAFT problem.
	createRec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems", map[string]any{
		"code":          "P2001",
		"slug":          "two-sum-draft",
		"title":         "两数之和",
		"difficulty":    "easy",
		"tags":          []string{"哈希", "数组", "哈希"},
		"statementMd":   "## 题目\n给定 $a,b$。",
		"timeLimitMs":   1000,
		"memoryLimitMb": 256,
	}, []*http.Cookie{setterCookie})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create problem status = %d, body = %s", createRec.Code, createRec.Body.String())
	}
	var created adminProblemDetailResponse
	if err := json.NewDecoder(createRec.Body).Decode(&created); err != nil {
		t.Fatal(err)
	}
	if created.Visibility != "DRAFT" || created.Published || len(created.Versions) != 1 || len(created.Tags) != 2 {
		t.Fatalf("unexpected created draft: %+v", created)
	}

	// Duplicate code/slug rejected with 409.
	dupRec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems", map[string]any{
		"code":          "P2001",
		"slug":          "other-slug",
		"title":         "dup",
		"difficulty":    "easy",
		"tags":          []string{},
		"statementMd":   "stmt",
		"timeLimitMs":   1000,
		"memoryLimitMb": 256,
	}, []*http.Cookie{setterCookie})
	if dupRec.Code != http.StatusConflict {
		t.Fatalf("duplicate code status = %d, want 409", dupRec.Code)
	}

	problemPath := "/api/v1/admin/problems/" + strconv.FormatInt(created.ID, 10)

	// 2. DRAFT problem must NOT be visible to regular users or accept submissions/sample runs.
	pubList := doJSONRequest(t, handler, http.MethodGet, "/api/v1/problems", nil, []*http.Cookie{studentCookie})
	if pubList.Code != http.StatusOK || strings.Contains(pubList.Body.String(), "two-sum-draft") {
		t.Fatalf("draft leaked in public list: %d %s", pubList.Code, pubList.Body.String())
	}
	pubDetail := doJSONRequest(t, handler, http.MethodGet, "/api/v1/problems/two-sum-draft", nil, []*http.Cookie{studentCookie})
	if pubDetail.Code != http.StatusNotFound {
		t.Fatalf("draft detail status = %d, want 404", pubDetail.Code)
	}
	pubSub := doJSONRequest(t, handler, http.MethodPost, "/api/v1/submissions", map[string]any{
		"problemId":  created.ID,
		"language":   "cpp20",
		"sourceCode": "int main(){return 0;}",
	}, []*http.Cookie{studentCookie})
	if pubSub.Code != http.StatusNotFound {
		t.Fatalf("submit to draft status = %d, want 404", pubSub.Code)
	}

	// 3. Cannot publish without an active READY testset.
	pubFail := doJSONRequest(t, handler, http.MethodPost, problemPath+"/publish", nil, []*http.Cookie{setterCookie})
	if pubFail.Code != http.StatusBadRequest {
		t.Fatalf("publish without testset status = %d, want 400", pubFail.Code)
	}

	// 4. Reject unsafe ZIP upload (path traversal).
	badBody, badCT := buildMultipartZIP(t, map[string]string{
		"../01.in": "1 2\n",
		"01.out":   "3\n",
	}, "")
	badUpload := doMultipartRequest(t, handler, problemPath+"/testsets", badBody, badCT, []*http.Cookie{setterCookie})
	if badUpload.Code != http.StatusBadRequest {
		t.Fatalf("unsafe zip upload status = %d, want 400, body = %s", badUpload.Code, badUpload.Body.String())
	}

	// 5. Upload valid ZIP with hidden case + sample ordinal 1.
	goodBody, goodCT := buildMultipartZIP(t, map[string]string{
		"01.in":  "1 2\r\n",
		"01.out": "3\r\n",
		"02.in":  "SECRET_INPUT_99\n",
		"02.ans": "SECRET_OUTPUT_99\n",
	}, "1")
	uploadRec := doMultipartRequest(t, handler, problemPath+"/testsets", goodBody, goodCT, []*http.Cookie{setterCookie})
	if uploadRec.Code != http.StatusCreated {
		t.Fatalf("valid zip upload status = %d, body = %s", uploadRec.Code, uploadRec.Body.String())
	}
	if strings.Contains(uploadRec.Body.String(), "SECRET_INPUT_99") {
		t.Fatal("upload response leaked hidden test case content")
	}
	var uploadedTS adminTestSetResponse
	if err := json.NewDecoder(uploadRec.Body).Decode(&uploadedTS); err != nil {
		t.Fatal(err)
	}
	if uploadedTS.CaseCount != 2 || len(uploadedTS.Manifests) != 2 || !uploadedTS.Manifests[0].IsSample || uploadedTS.Manifests[1].IsSample {
		t.Fatalf("unexpected uploaded testset: %+v", uploadedTS)
	}

	// 6. Activate testset and save problem version v2.
	activateRec := doJSONRequest(t, handler, http.MethodPost, problemPath+"/activate-testset", map[string]any{
		"testsetId": uploadedTS.ID,
	}, []*http.Cookie{setterCookie})
	if activateRec.Code != http.StatusOK {
		t.Fatalf("activate testset status = %d, body = %s", activateRec.Code, activateRec.Body.String())
	}

	updateRec := doJSONRequest(t, handler, http.MethodPut, problemPath, map[string]any{
		"title":         "两数之和（修订）",
		"difficulty":    "medium",
		"tags":          []string{"哈希"},
		"statementMd":   "## 题目 v2",
		"timeLimitMs":   1500,
		"memoryLimitMb": 512,
	}, []*http.Cookie{setterCookie})
	if updateRec.Code != http.StatusOK {
		t.Fatalf("update problem status = %d, body = %s", updateRec.Code, updateRec.Body.String())
	}
	var updated adminProblemDetailResponse
	if err := json.NewDecoder(updateRec.Body).Decode(&updated); err != nil {
		t.Fatal(err)
	}
	if len(updated.Versions) != 2 || updated.Versions[0].VersionNum != 2 || updated.TimeLimitMs != 1500 {
		t.Fatalf("unexpected updated problem: %+v", updated)
	}

	// 7. Verify solution triggers verification task & polling endpoint returns it.
	verifyRec := doJSONRequest(t, handler, http.MethodPost, problemPath+"/verify-solution", map[string]any{
		"testsetId":  uploadedTS.ID,
		"language":   "cpp20",
		"sourceCode": "#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}\n",
	}, []*http.Cookie{setterCookie})
	if verifyRec.Code != http.StatusAccepted {
		t.Fatalf("verify-solution status = %d, body = %s", verifyRec.Code, verifyRec.Body.String())
	}
	var verification solutionVerificationResponse
	if err := json.NewDecoder(verifyRec.Body).Decode(&verification); err != nil {
		t.Fatal(err)
	}
	pollRec := doJSONRequest(t, handler, http.MethodGet, problemPath+"/verifications/"+verification.ID.String(), nil, []*http.Cookie{setterCookie})
	if pollRec.Code != http.StatusOK {
		t.Fatalf("poll verification status = %d, body = %s", pollRec.Code, pollRec.Body.String())
	}

	// 8. Publish problem -> becomes visible in public problem list & detail (samples only, no hidden data).
	pubOK := doJSONRequest(t, handler, http.MethodPost, problemPath+"/publish", map[string]any{
		"visibility": "PUBLIC",
	}, []*http.Cookie{setterCookie})
	if pubOK.Code != http.StatusOK {
		t.Fatalf("publish status = %d, body = %s", pubOK.Code, pubOK.Body.String())
	}
	pubDetailAfter := doJSONRequest(t, handler, http.MethodGet, "/api/v1/problems/two-sum-draft", nil, []*http.Cookie{studentCookie})
	if pubDetailAfter.Code != http.StatusOK {
		t.Fatalf("published detail status = %d, want 200", pubDetailAfter.Code)
	}
	if strings.Contains(pubDetailAfter.Body.String(), "SECRET_INPUT_99") || !strings.Contains(pubDetailAfter.Body.String(), "1 2\\n") {
		t.Fatalf("unexpected public problem detail body: %s", pubDetailAfter.Body.String())
	}

	// 9. Archive problem -> disappears from public API again.
	archRec := doJSONRequest(t, handler, http.MethodPost, problemPath+"/archive", nil, []*http.Cookie{setterCookie})
	if archRec.Code != http.StatusOK {
		t.Fatalf("archive status = %d, body = %s", archRec.Code, archRec.Body.String())
	}
	pubDetailArchived := doJSONRequest(t, handler, http.MethodGet, "/api/v1/problems/two-sum-draft", nil, []*http.Cookie{studentCookie})
	if pubDetailArchived.Code != http.StatusNotFound {
		t.Fatalf("archived detail status = %d, want 404", pubDetailArchived.Code)
	}

	// 10. Tag creation and duplicate rejection.
	tagRec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/tags", map[string]any{"name": "图论"}, []*http.Cookie{setterCookie})
	if tagRec.Code != http.StatusCreated {
		t.Fatalf("create tag status = %d, body = %s", tagRec.Code, tagRec.Body.String())
	}
	tagDup := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/tags", map[string]any{"name": "图论"}, []*http.Cookie{setterCookie})
	if tagDup.Code != http.StatusConflict {
		t.Fatalf("duplicate tag status = %d, want 409", tagDup.Code)
	}
	xssTag := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/tags", map[string]any{"name": `<script>alert(1)</script>树状数组`}, []*http.Cookie{setterCookie})
	if xssTag.Code != http.StatusCreated {
		t.Fatalf("xss tag status = %d, body = %s", xssTag.Code, xssTag.Body.String())
	}
	var xssTagBody adminTagItemResponse
	if err := json.NewDecoder(xssTag.Body).Decode(&xssTagBody); err != nil {
		t.Fatal(err)
	}
	if xssTagBody.Name != "树状数组" {
		t.Fatalf("sanitized tag = %q, want 树状数组", xssTagBody.Name)
	}

	xssProblem := doJSONRequest(t, handler, http.MethodPost, "/api/v1/admin/problems", map[string]any{
		"code":          "PXSS1",
		"slug":          "xss-sanitize-test",
		"title":         `Safe <script>alert(1)</script> Title`,
		"difficulty":    "easy",
		"tags":          []string{`<img src=x onerror=alert(1)>图论`},
		"statementMd":   "描述 $a < b$\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1))\n\n```cpp\n#include <iostream>\n```",
		"timeLimitMs":   1000,
		"memoryLimitMb": 256,
	}, []*http.Cookie{setterCookie})
	if xssProblem.Code != http.StatusCreated {
		t.Fatalf("xss problem status = %d, body = %s", xssProblem.Code, xssProblem.Body.String())
	}
	var xssDetail adminProblemDetailResponse
	if err := json.NewDecoder(xssProblem.Body).Decode(&xssDetail); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(xssDetail.Title, "<script") ||
		strings.Contains(xssDetail.StatementMD, "<script") ||
		strings.Contains(strings.ToLower(xssDetail.StatementMD), "javascript:") ||
		!strings.Contains(xssDetail.StatementMD, "#include <iostream>") {
		t.Fatalf("problem was not properly sanitized: %+v", xssDetail)
	}
	if len(xssDetail.Tags) != 1 || xssDetail.Tags[0] != "图论" {
		t.Fatalf("problem tags = %+v, want [图论]", xssDetail.Tags)
	}

	// 11. Audit log coverage.
	actions := mem.AuditActions()
	for _, want := range []string{
		"admin.problem_created",
		"admin.testset_uploaded",
		"admin.testset_activated",
		"admin.problem_updated",
		"admin.solution_verify_requested",
		"admin.problem_published",
		"admin.problem_archived",
		"admin.tag_created",
	} {
		if !slices.Contains(actions, want) {
			t.Errorf("missing audit action %q in %v", want, actions)
		}
	}
}
