package httpserver

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func TestRouterAndResponsesMatchOpenAPIContract(t *testing.T) {
	specPath := filepath.Clean("../../../../contracts/openapi.yaml")
	raw, err := os.ReadFile(specPath)
	if err != nil {
		t.Fatalf("read %s: %v", specPath, err)
	}

	doc, err := parseContractYAML(string(raw))
	if err != nil {
		t.Fatalf("parse %s: %v", specPath, err)
	}

	pathsNode, ok := doc["paths"].(map[string]any)
	if !ok {
		t.Fatalf("%s missing paths mapping", specPath)
	}
	componentsNode, ok := doc["components"].(map[string]any)
	if !ok {
		t.Fatalf("%s missing components mapping", specPath)
	}
	schemasNode, ok := componentsNode["schemas"].(map[string]any)
	if !ok {
		t.Fatalf("%s missing components.schemas mapping", specPath)
	}

	genTSPath := filepath.Clean("../../../../apps/web/src/lib/api-contract.gen.ts")
	genTSRaw, err := os.ReadFile(genTSPath)
	if err != nil {
		t.Fatalf("read %s: %v", genTSPath, err)
	}
	genTS := string(genTSRaw)
	for schemaName := range schemasNode {
		if !strings.Contains(genTS, "    "+schemaName+": ") {
			t.Errorf("%s is missing generated TypeScript schema %q", genTSPath, schemaName)
		}
	}

	expectedOps := map[string]struct{}{}
	for routePath, methodsRaw := range pathsNode {
		methodsMap, ok := methodsRaw.(map[string]any)
		if !ok {
			t.Fatalf("path %s must map HTTP methods", routePath)
		}
		for method := range methodsMap {
			expectedOps[strings.ToUpper(method)+" "+routePath] = struct{}{}
		}
	}

	submissionID := uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f")
	sampleRunID := uuid.MustParse("88888888-2222-3333-4444-555555555555")
	verdictAC := "AC"
	expectedOut := "3\n"
	timeMs := int32(12)
	memoryKb := int32(2048)
	finishedAt := time.Date(2026, 11, 25, 4, 0, 2, 0, time.UTC)

	fake := &fakeStore{
		listResult: store.ListProblemsResult{
			Items: []store.ProblemSummary{{
				ID:            1,
				Code:          "P1001",
				Slug:          "a-plus-b",
				Title:         "A + B Problem",
				Difficulty:    "easy",
				Tags:          []string{"入门"},
				TimeLimitMs:   1000,
				MemoryLimitMb: 256,
				SampleCount:   1,
				UserStatus:    "SOLVED",
			}},
			Total:            1,
			SolvedCount:      1,
			Tags:             []string{"入门"},
			TagCounts:        map[string]int{"入门": 1},
			DifficultyCounts: map[string]int{"easy": 1, "medium": 0, "hard": 0},
		},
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
			StatementMD: "## 题目描述",
			Samples:     []store.Sample{{Input: "1 2\n", Output: "3\n"}},
		},
		problemSummary: store.ProblemSummary{ID: 1, Code: "P1001", Slug: "a-plus-b", Title: "A + B Problem"},
		createdSubmission: store.Submission{
			ID:        submissionID,
			Status:    "PENDING",
			CreatedAt: time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
		},
		submission: store.Submission{
			ID:           submissionID,
			Username:     "contract_user",
			ProblemID:    1,
			ProblemCode:  "P1001",
			ProblemSlug:  "a-plus-b",
			ProblemTitle: "A + B Problem",
			Language:     "cpp20",
			SourceCode:   "int main(){return 0;}",
			Status:       "FINISHED",
			Verdict:      &verdictAC,
			JudgeMode:    "ioi",
			PassedCount:  int32PtrTest(6),
			TotalCount:   6,
			CurrentCase:  6,
			TimeMs:       &timeMs,
			MemoryKb:     &memoryKb,
			TestResults: []store.SubmissionTestResult{
				{Ordinal: 1, IsSample: true, Verdict: "AC", TimeMs: 4, MemoryKb: 1024},
			},
			CreatedAt:  time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
			FinishedAt: &finishedAt,
		},
		submissionsList: store.ListSubmissionsResult{
			Items: []store.SubmissionListItem{{
				ID:           submissionID,
				Username:     "contract_user",
				ProblemID:    1,
				ProblemCode:  "P1001",
				ProblemSlug:  "a-plus-b",
				ProblemTitle: "A + B Problem",
				Language:     "cpp20",
				Status:       "FINISHED",
				Verdict:      &verdictAC,
				JudgeMode:    "ioi",
				PassedCount:  int32PtrTest(6),
				TotalCount:   6,
				CurrentCase:  6,
				TimeMs:       &timeMs,
				MemoryKb:     &memoryKb,
				CreatedAt:    time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
				FinishedAt:   &finishedAt,
			}},
			Total: 1,
		},
		checkInStatus: store.DailyCheckInStatus{
			TotalDays:  2,
			StreakDays: 2,
			Today: &store.DailyCheckInRecord{
				CheckInDate: "2026-12-24",
				Fortune:     "吉",
				Quote: store.CheckInQuote{
					ID:      "quote-1",
					Content: "路曼曼其修远兮，吾将上下而求索。",
					Source:  "屈原",
				},
			},
		},
		createdSampleRun: store.SampleRun{
			ID:        sampleRunID,
			ProblemID: 1,
			Language:  "python3",
			Status:    "PENDING",
			Cases:     []store.SampleCaseResult{},
			CreatedAt: time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
		},
		sampleRun: store.SampleRun{
			ID:        sampleRunID,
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
				MemoryKb:       1024,
			}},
			CreatedAt:  time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC),
			FinishedAt: &finishedAt,
		},
	}

	plainHandler := New(Options{
		Logger:            slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:           "test-version",
		Store:             fake,
		Sessions:          session.New(false),
		SampleWaitTimeout: -1,
	})
	routes, ok := plainHandler.(chi.Routes)
	if !ok {
		t.Fatal("API handler does not implement chi.Routes")
	}

	actualOps := map[string]struct{}{}
	if err := chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		normalized := strings.TrimSuffix(route, "/")
		actualOps[strings.ToUpper(method)+" "+normalized] = struct{}{}
		return nil
	}); err != nil {
		t.Fatalf("walk chi routes: %v", err)
	}

	for op := range expectedOps {
		if _, exists := actualOps[op]; !exists {
			t.Errorf("OpenAPI operation %q is not registered on router", op)
		}
	}
	for op := range actualOps {
		if _, exists := expectedOps[op]; !exists {
			t.Errorf("router operation %q is missing from contracts/openapi.yaml", op)
		}
	}

	token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{9}, 32))
	checks := []struct {
		name       string
		schemaName string
		wantStatus int
		buildReq   func() *http.Request
	}{
		{
			name:       "GET /api/v1/healthz",
			schemaName: "HealthResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				return httptest.NewRequest(http.MethodGet, "/api/v1/healthz", nil)
			},
		},
		{
			name:       "GET /api/v1/readyz",
			schemaName: "ReadyResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				return httptest.NewRequest(http.MethodGet, "/api/v1/readyz", nil)
			},
		},
		{
			name:       "GET /api/v1/me/check-in",
			schemaName: "DailyCheckInResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				return httptest.NewRequest(http.MethodGet, "/api/v1/me/check-in?timeZone=UTC", nil)
			},
		},
		{
			name:       "POST /api/v1/me/check-in",
			schemaName: "DailyCheckInResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				req := httptest.NewRequest(http.MethodPost, "/api/v1/me/check-in", strings.NewReader(`{"timeZone":"UTC"}`))
				req.Header.Set("Content-Type", "application/json")
				return req
			},
		},
		{
			name:       "GET /api/v1/problems",
			schemaName: "ProblemListResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				return httptest.NewRequest(http.MethodGet, "/api/v1/problems", nil)
			},
		},
		{
			name:       "GET /api/v1/problems/{slug}",
			schemaName: "ProblemDetail",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				return httptest.NewRequest(http.MethodGet, "/api/v1/problems/a-plus-b", nil)
			},
		},
		{
			name:       "GET /api/v1/submissions",
			schemaName: "SubmissionListResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions", nil)
				req.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
				return req
			},
		},
		{
			name:       "POST /api/v1/problems/{slug}/run-samples",
			schemaName: "SampleRunResponse",
			wantStatus: http.StatusAccepted,
			buildReq: func() *http.Request {
				req := httptest.NewRequest(
					http.MethodPost,
					"/api/v1/problems/a-plus-b/run-samples",
					strings.NewReader(`{"language":"python3","sourceCode":"print(3)"}`),
				)
				req.Header.Set("Content-Type", "application/json")
				return req
			},
		},
		{
			name:       "GET /api/v1/sample-runs/{id}",
			schemaName: "SampleRunResponse",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				req := httptest.NewRequest(http.MethodGet, "/api/v1/sample-runs/"+sampleRunID.String(), nil)
				req.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
				return req
			},
		},
		{
			name:       "POST /api/v1/submissions",
			schemaName: "CreateSubmissionResponse",
			wantStatus: http.StatusAccepted,
			buildReq: func() *http.Request {
				req := httptest.NewRequest(
					http.MethodPost,
					"/api/v1/submissions",
					strings.NewReader(`{"problemId":1,"language":"cpp20","sourceCode":"int main(){return 0;}"}`),
				)
				req.Header.Set("Content-Type", "application/json")
				return req
			},
		},
		{
			name:       "GET /api/v1/submissions/{id}",
			schemaName: "Submission",
			wantStatus: http.StatusOK,
			buildReq: func() *http.Request {
				req := httptest.NewRequest(http.MethodGet, "/api/v1/submissions/"+submissionID.String(), nil)
				req.AddCookie(&http.Cookie{Name: session.CookieName, Value: token})
				return req
			},
		},
		{
			name:       "ErrorEnvelope on 404",
			schemaName: "ErrorEnvelope",
			wantStatus: http.StatusNotFound,
			buildReq: func() *http.Request {
				return httptest.NewRequest(http.MethodGet, "/api/v1/unknown", nil)
			},
		},
	}

	for _, check := range checks {
		t.Run(check.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			newTestServer(t, fake).ServeHTTP(rec, check.buildReq())
			if rec.Code != check.wantStatus {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, check.wantStatus, rec.Body.String())
			}

			var payload any
			if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
				t.Fatalf("decode JSON: %v", err)
			}

			schema, ok := schemasNode[check.schemaName].(map[string]any)
			if !ok {
				t.Fatalf("schema %q missing from OpenAPI", check.schemaName)
			}
			assertMatchesOpenAPISchema(t, schemasNode, schema, payload, check.schemaName)
		})
	}
}

func assertMatchesOpenAPISchema(
	t *testing.T,
	schemas map[string]any,
	schema map[string]any,
	value any,
	path string,
) {
	t.Helper()

	if ref, ok := schema["$ref"].(string); ok {
		const prefix = "#/components/schemas/"
		targetName := strings.TrimPrefix(ref, prefix)
		target, exists := schemas[targetName].(map[string]any)
		if !exists {
			t.Fatalf("%s: unresolved $ref %q", path, ref)
		}
		assertMatchesOpenAPISchema(t, schemas, target, value, path)
		return
	}

	if oneOf, ok := schema["oneOf"].([]any); ok {
		for _, candidateRaw := range oneOf {
			candidate, ok := candidateRaw.(map[string]any)
			if !ok {
				continue
			}
			if candidate["type"] == "null" && value == nil {
				return
			}
			if value != nil && candidate["type"] != "null" {
				assertMatchesOpenAPISchema(t, schemas, candidate, value, path)
				return
			}
		}
		t.Fatalf("%s: value %#v did not match any oneOf branch", path, value)
	}

	if enumValues, ok := schema["enum"].([]any); ok {
		strVal, isStr := value.(string)
		if !isStr {
			t.Fatalf("%s: expected enum string, got %T", path, value)
		}
		for _, allowed := range enumValues {
			if allowed == strVal {
				return
			}
		}
		t.Fatalf("%s: value %q not in enum %v", path, strVal, enumValues)
	}

	if unionTypes, ok := schema["type"].([]any); ok {
		if value == nil && slices.Contains(unionTypes, any("null")) {
			return
		}
		for _, member := range unionTypes {
			if member == "null" {
				continue
			}
			if matchesPrimitiveType(member.(string), value) {
				return
			}
		}
		t.Fatalf("%s: value %#v does not match union types %v", path, value, unionTypes)
	}

	typeName, _ := schema["type"].(string)
	switch typeName {
	case "object":
		obj, ok := value.(map[string]any)
		if !ok {
			t.Fatalf("%s: expected JSON object, got %T", path, value)
		}
		props, _ := schema["properties"].(map[string]any)
		requiredList, _ := schema["required"].([]any)
		for _, reqKeyRaw := range requiredList {
			reqKey := reqKeyRaw.(string)
			if _, exists := obj[reqKey]; !exists {
				t.Errorf("%s: missing required property %q", path, reqKey)
			}
		}
		for key, propVal := range obj {
			propSchemaRaw, declared := props[key]
			if !declared {
				if schema["additionalProperties"] == false {
					t.Errorf("%s: undeclared property %q returned by handler", path, key)
				}
				continue
			}
			assertMatchesOpenAPISchema(t, schemas, propSchemaRaw.(map[string]any), propVal, path+"."+key)
		}
	case "array":
		items, ok := value.([]any)
		if !ok {
			t.Fatalf("%s: expected JSON array, got %T", path, value)
		}
		itemSchema := schema["items"].(map[string]any)
		for idx, elem := range items {
			assertMatchesOpenAPISchema(t, schemas, itemSchema, elem, fmt.Sprintf("%s[%d]", path, idx))
		}
	default:
		if !matchesPrimitiveType(typeName, value) {
			t.Fatalf("%s: expected OpenAPI type %q, got %#v", path, typeName, value)
		}
	}
}

func matchesPrimitiveType(typeName string, value any) bool {
	switch typeName {
	case "string":
		_, ok := value.(string)
		return ok
	case "integer":
		num, ok := value.(float64)
		return ok && num == float64(int64(num))
	case "number":
		_, ok := value.(float64)
		return ok
	case "boolean":
		_, ok := value.(bool)
		return ok
	case "null":
		return value == nil
	default:
		return false
	}
}

type yamlLine struct {
	number int
	indent int
	text   string
}

func parseContractYAML(source string) (map[string]any, error) {
	var lines []yamlLine
	for idx, raw := range strings.Split(source, "\n") {
		raw = strings.TrimRight(raw, "\r")
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		indent := len(raw) - len(strings.TrimLeft(raw, " "))
		lines = append(lines, yamlLine{number: idx + 1, indent: indent, text: trimmed})
	}
	if len(lines) == 0 {
		return nil, fmt.Errorf("empty YAML file")
	}

	cursor := 0
	var parseNode func(baseIndent int) (any, error)
	parseNode = func(baseIndent int) (any, error) {
		if cursor >= len(lines) {
			return nil, nil
		}
		first := lines[cursor]
		if first.text == "-" || strings.HasPrefix(first.text, "- ") {
			var seq []any
			for cursor < len(lines) && lines[cursor].indent == baseIndent {
				entry := lines[cursor]
				if entry.text == "-" {
					cursor++
					if cursor >= len(lines) || lines[cursor].indent <= baseIndent {
						seq = append(seq, nil)
					} else {
						child, err := parseNode(lines[cursor].indent)
						if err != nil {
							return nil, err
						}
						seq = append(seq, child)
					}
				} else if strings.HasPrefix(entry.text, "- ") {
					cursor++
					val, err := parseYAMLInlineValue(strings.TrimSpace(entry.text[2:]), entry.number)
					if err != nil {
						return nil, err
					}
					seq = append(seq, val)
				} else {
					break
				}
			}
			return seq, nil
		}

		mapping := map[string]any{}
		for cursor < len(lines) && lines[cursor].indent == baseIndent {
			entry := lines[cursor]
			key, rest, err := splitYAMLKeyValue(entry.text, entry.number)
			if err != nil {
				return nil, err
			}
			cursor++
			if rest != "" {
				val, err := parseYAMLInlineValue(rest, entry.number)
				if err != nil {
					return nil, err
				}
				mapping[key] = val
			} else if cursor < len(lines) && lines[cursor].indent > baseIndent {
				child, err := parseNode(lines[cursor].indent)
				if err != nil {
					return nil, err
				}
				mapping[key] = child
			} else {
				mapping[key] = nil
			}
		}
		return mapping, nil
	}

	root, err := parseNode(lines[0].indent)
	if err != nil {
		return nil, err
	}
	rootMap, ok := root.(map[string]any)
	if !ok {
		return nil, fmt.Errorf("root must be a YAML mapping")
	}
	return rootMap, nil
}

func splitYAMLKeyValue(text string, lineNumber int) (string, string, error) {
	inQuotes := false
	escaped := false
	for i := 0; i < len(text); i++ {
		ch := text[i]
		if escaped {
			escaped = false
			continue
		}
		if ch == '\\' {
			escaped = true
			continue
		}
		if ch == '"' {
			inQuotes = !inQuotes
			continue
		}
		if ch == ':' && !inQuotes {
			rawKey := strings.TrimSpace(text[:i])
			key := rawKey
			if strings.HasPrefix(rawKey, `"`) {
				if err := json.Unmarshal([]byte(rawKey), &key); err != nil {
					return "", "", fmt.Errorf("line %d key: %w", lineNumber, err)
				}
			}
			return key, strings.TrimSpace(text[i+1:]), nil
		}
	}
	return "", "", fmt.Errorf("line %d: expected key: value", lineNumber)
}

func parseYAMLInlineValue(raw string, lineNumber int) (any, error) {
	switch raw {
	case "true":
		return true, nil
	case "false":
		return false, nil
	case "null":
		return nil, nil
	}
	if n, err := strconv.ParseInt(raw, 10, 64); err == nil {
		return n, nil
	}
	if strings.HasPrefix(raw, `"`) || strings.HasPrefix(raw, `[`) {
		var val any
		if err := json.Unmarshal([]byte(raw), &val); err != nil {
			return nil, fmt.Errorf("line %d inline JSON: %w", lineNumber, err)
		}
		return val, nil
	}
	if strings.HasPrefix(raw, "{") && strings.HasSuffix(raw, "}") {
		inner := strings.TrimSpace(raw[1 : len(raw)-1])
		obj := map[string]any{}
		if inner == "" {
			return obj, nil
		}
		for _, part := range strings.Split(inner, ",") {
			key, rest, err := splitYAMLKeyValue(strings.TrimSpace(part), lineNumber)
			if err != nil {
				return nil, err
			}
			val, err := parseYAMLInlineValue(rest, lineNumber)
			if err != nil {
				return nil, err
			}
			obj[key] = val
		}
		return obj, nil
	}
	return raw, nil
}
