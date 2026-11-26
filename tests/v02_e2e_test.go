package tests_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/redisclient"
	"github.com/awdec/modern-oj/internal/testset"
)

func freeLoopbackAddr(t *testing.T) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("allocate port: %v", err)
	}
	addr := ln.Addr().String()
	_ = ln.Close()
	return addr
}

func TestLiveV02FullEndToEndAndRollbackDrill(t *testing.T) {
	if os.Getenv("RUN_V02_FULL_VERIFY") != "1" {
		t.Skip("set RUN_V02_FULL_VERIFY=1 to execute live end-to-end V0.2 verification")
	}

	baseDB := os.Getenv("TEST_DATABASE_URL")
	if baseDB == "" {
		baseDB = "postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable"
	}
	judgeURL := os.Getenv("TEST_JUDGE_URL")
	if judgeURL == "" {
		judgeURL = "http://127.0.0.1:5050"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatalf("rand: %v", err)
	}
	schemaName := "v02_verify_" + hex.EncodeToString(suffix[:])

	rootPool, err := pgxpool.New(ctx, baseDB)
	if err != nil {
		t.Fatalf("connect root postgres: %v", err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schemaName); err != nil {
		rootPool.Close()
		t.Fatalf("create schema: %v", err)
	}
	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = rootPool.Exec(cleanCtx, "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
	})

	parsedURL, err := url.Parse(baseDB)
	if err != nil {
		t.Fatalf("parse db url: %v", err)
	}
	q := parsedURL.Query()
	q.Set("search_path", schemaName)
	parsedURL.RawQuery = q.Encode()
	scopedDB := parsedURL.String()

	// 1. Migration Up -> DownTo(3) rollback drill -> Up(13) re-apply.
	sqlDB, err := sql.Open("pgx", scopedDB)
	if err != nil {
		t.Fatalf("open sql.DB: %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		_ = sqlDB.Close()
		t.Fatalf("initial migrations.Up: %v", err)
	}
	if err := migrations.DownTo(sqlDB, 3); err != nil {
		_ = sqlDB.Close()
		t.Fatalf("rollback drill DownTo(3): %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		_ = sqlDB.Close()
		t.Fatalf("re-apply migrations.Up: %v", err)
	}
	_ = sqlDB.Close()
	t.Log("PASS: migration rollback drill (v13 -> v3 -> v13) succeeded")

	archivePool, err := pgxpool.New(ctx, scopedDB)
	if err != nil {
		t.Fatalf("connect archive database: %v", err)
	}
	objectRoot := t.TempDir()
	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: objectRoot})
	if err != nil {
		archivePool.Close()
		t.Fatalf("open object storage: %v", err)
	}
	archiveResult, err := testset.ArchiveLegacy(ctx, archivePool, objects)
	archivePool.Close()
	if err != nil || archiveResult.TestSets != 8 || archiveResult.Cases != 56 {
		t.Fatalf("archive legacy test sets = (%+v, %v)", archiveResult, err)
	}
	t.Log("PASS: archived 8 test sets and 56 cases into private object storage")

	// 2. Start embedded Redis server, build & launch API + Judge Worker.
	miniRedis, err := redisclient.StartMiniServer()
	if err != nil {
		t.Fatalf("start mini redis: %v", err)
	}
	defer miniRedis.Close()

	repoRoot, err := filepath.Abs("..")
	if err != nil {
		t.Fatalf("abs repo root: %v", err)
	}
	tmpBin := t.TempDir()
	apiBin := filepath.Join(tmpBin, "api")
	workerBin := filepath.Join(tmpBin, "judge-worker")

	for _, buildTarget := range []struct {
		out string
		pkg string
	}{
		{apiBin, "./apps/api/cmd/api"},
		{workerBin, "./services/judge-worker/cmd/worker"},
	} {
		buildCmd := exec.CommandContext(ctx, "go", "build", "-o", buildTarget.out, buildTarget.pkg)
		buildCmd.Dir = repoRoot
		if out, bErr := buildCmd.CombinedOutput(); bErr != nil {
			t.Fatalf("build %s: %v\n%s", buildTarget.pkg, bErr, string(out))
		}
	}

	apiAddr := freeLoopbackAddr(t)
	apiMetricsAddr := freeLoopbackAddr(t)
	workerMetricsAddr := freeLoopbackAddr(t)
	apiBaseURL := "http://" + apiAddr

	procCtx, stopProcs := context.WithCancel(ctx)
	defer stopProcs()

	apiCmd := exec.CommandContext(procCtx, apiBin)
	apiCmd.Dir = repoRoot
	apiCmd.Env = append(os.Environ(),
		"APP_ENV=development",
		"API_ADDR="+apiAddr,
		"API_METRICS_ADDR="+apiMetricsAddr,
		"DATABASE_URL="+scopedDB,
		"REDIS_URL="+miniRedis.URL(),
		"OBJSTORE_DRIVER=file",
		"OBJSTORE_FILE_ROOT="+objectRoot,
		"SUBMIT_DAILY_QUOTA=1000",
		"SUBMIT_RATE_IP_PER_MIN=100",
		"SUBMIT_RATE_SESSION_PER_MIN=50",
		"SAMPLE_RATE_IP_PER_MIN=30",
		"SAMPLE_RATE_SESSION_PER_MIN=10",
		"AUTH_RATE_IP_PER_MIN=100",
	)
	if err := apiCmd.Start(); err != nil {
		t.Fatalf("start api: %v", err)
	}
	t.Cleanup(func() {
		stopProcs()
		_ = apiCmd.Wait()
	})

	workerCmd := exec.CommandContext(procCtx, workerBin)
	workerCmd.Dir = repoRoot
	workerCmd.Env = append(os.Environ(),
		"WORKER_ID=e2e-worker-1",
		"WORKER_METRICS_ADDR="+workerMetricsAddr,
		"DATABASE_URL="+scopedDB,
		"REDIS_URL="+miniRedis.URL(),
		"JUDGE_URL="+judgeURL,
		"WORKER_POLL_INTERVAL=100ms",
		"OBJSTORE_DRIVER=file",
		"OBJSTORE_FILE_ROOT="+objectRoot,
		"WORKER_TESTSET_CACHE_DIR="+filepath.Join(tmpBin, "testset-cache"),
		"WORKER_TESTSET_CACHE_MAX_BYTES=1073741824",
	)
	if err := workerCmd.Start(); err != nil {
		t.Fatalf("start worker: %v", err)
	}
	t.Cleanup(func() {
		stopProcs()
		_ = workerCmd.Wait()
	})

	// Wait for /api/v1/readyz.
	ready := false
	for i := 0; i < 50; i++ {
		resp, rErr := http.Get(apiBaseURL + "/api/v1/readyz")
		if rErr == nil {
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				ready = true
				break
			}
		}
		time.Sleep(100 * time.Millisecond)
	}
	if !ready {
		t.Fatal("API did not become ready in time")
	}

	// 3. Bootstrap admin account and initial invitations.
	adminBootstrapBin := filepath.Join(tmpBin, "admin-bootstrap")
	buildCmd := exec.CommandContext(ctx, "go", "build", "-o", adminBootstrapBin, "./apps/api/cmd/admin-bootstrap")
	buildCmd.Dir = repoRoot
	if out, bErr := buildCmd.CombinedOutput(); bErr != nil {
		t.Fatalf("build admin-bootstrap: %v\n%s", bErr, string(out))
	}
	bootstrapCmd := exec.CommandContext(ctx, adminBootstrapBin, "--invites=3", "--max-uses=10", "--note=e2e")
	bootstrapCmd.Dir = repoRoot
	bootstrapCmd.Env = append(os.Environ(), "DATABASE_URL="+scopedDB, "OJ_ADMIN_PASSWORD=admin_dev_password")
	bootstrapOut, bErr := bootstrapCmd.CombinedOutput()
	if bErr != nil {
		t.Fatalf("admin-bootstrap failed: %v\n%s", bErr, string(bootstrapOut))
	}
	var inviteCode string
	for _, line := range strings.Split(string(bootstrapOut), "\n") {
		if strings.HasPrefix(line, "invitation code: ") {
			fields := strings.Fields(strings.TrimPrefix(line, "invitation code: "))
			if len(fields) > 0 {
				inviteCode = fields[0]
				break
			}
		}
	}
	if inviteCode == "" {
		t.Fatalf("failed to parse invitation code from admin-bootstrap output:\n%s", string(bootstrapOut))
	}
	t.Log("PASS: admin-bootstrap completed")

	// 4. Run scripts/verify-judge.py (16/16 C++20 + Python 3 fixtures including OLE, CE, TLE, MLE, RE).
	verifyJudgeCmd := exec.CommandContext(ctx, "python3", filepath.Join(repoRoot, "scripts/verify-judge.py"))
	verifyJudgeCmd.Env = append(os.Environ(), "OJ_BASE_URL="+apiBaseURL, "OJ_TEST_USERNAME=admin", "OJ_TEST_PASSWORD=admin_dev_password")
	judgeOut, err := verifyJudgeCmd.CombinedOutput()
	if err != nil {
		t.Fatalf("verify-judge.py failed: %v\n%s", err, string(judgeOut))
	}
	t.Logf("verify-judge.py output:\n%s", strings.TrimSpace(string(judgeOut)))

	// 5. Run scripts/verify-concurrency.py (10 concurrent submissions).
	verifyConcCmd := exec.CommandContext(ctx, "python3", filepath.Join(repoRoot, "scripts/verify-concurrency.py"))
	verifyConcCmd.Env = append(os.Environ(), "OJ_BASE_URL="+apiBaseURL, "OJ_TEST_USERNAME=admin", "OJ_TEST_PASSWORD=admin_dev_password")
	concOut, err := verifyConcCmd.CombinedOutput()
	if err != nil {
		t.Fatalf("verify-concurrency.py failed: %v\n%s", err, string(concOut))
	}
	t.Logf("verify-concurrency.py output:\n%s", strings.TrimSpace(string(concOut)))

	// 6. Register a fresh user via invitation code and verify Run Samples without polluting formal submissions.
	jar, _ := cookiejar.New(nil)
	userClient := &http.Client{Jar: jar, Timeout: 20 * time.Second}
	regBody := `{"username":"e2e_user","password":"e2e_user_pass_1","inviteCode":"` + inviteCode + `"}`
	regResp, err := userClient.Post(apiBaseURL+"/api/v1/auth/register", "application/json", strings.NewReader(regBody))
	if err != nil {
		t.Fatalf("POST /auth/register: %v", err)
	}
	regBytes, _ := io.ReadAll(regResp.Body)
	_ = regResp.Body.Close()
	if regResp.StatusCode != http.StatusCreated {
		t.Fatalf("register status = %d, want 201; body=%s", regResp.StatusCode, string(regBytes))
	}

	sampleReqBody := `{"language":"python3","sourceCode":"import sys\na,b=map(int,sys.stdin.read().split())\nprint(a+b)\n","customInput":"100 250\n"}`
	sampleResp, err := userClient.Post(
		apiBaseURL+"/api/v1/problems/a-plus-b/run-samples",
		"application/json",
		strings.NewReader(sampleReqBody),
	)
	if err != nil {
		t.Fatalf("POST run-samples: %v", err)
	}
	sampleBytes, _ := io.ReadAll(sampleResp.Body)
	_ = sampleResp.Body.Close()
	if sampleResp.StatusCode != http.StatusOK {
		t.Fatalf("run-samples status = %d, want 200; body=%s", sampleResp.StatusCode, string(sampleBytes))
	}
	if !strings.Contains(string(sampleBytes), `"actualOutput":"350\n"`) {
		t.Fatalf("unexpected sample run body: %s", string(sampleBytes))
	}

	// Submission list for this session must still be 0 after sample run!
	histResp0, err := userClient.Get(apiBaseURL + "/api/v1/submissions")
	if err != nil {
		t.Fatalf("GET /submissions: %v", err)
	}
	var hist0 struct {
		Total int `json:"total"`
	}
	_ = json.NewDecoder(histResp0.Body).Decode(&hist0)
	_ = histResp0.Body.Close()
	if hist0.Total != 0 {
		t.Fatalf("sample run must not pollute submissions; total = %d, want 0", hist0.Total)
	}

	// 6. Submit Python 3 AC and watch real SSE stream through completion!
	subBody := `{"problemId":1,"language":"python3","sourceCode":"import sys\na,b=map(int,sys.stdin.read().split())\nprint(a+b)\n"}`
	createResp, err := userClient.Post(apiBaseURL+"/api/v1/submissions", "application/json", strings.NewReader(subBody))
	if err != nil {
		t.Fatalf("POST /submissions: %v", err)
	}
	var created struct {
		SubmissionID string `json:"submissionId"`
	}
	_ = json.NewDecoder(createResp.Body).Decode(&created)
	_ = createResp.Body.Close()

	sseResp, err := userClient.Get(apiBaseURL + "/api/v1/submissions/" + created.SubmissionID + "/events")
	if err != nil {
		t.Fatalf("GET SSE events: %v", err)
	}
	sseBytes, _ := io.ReadAll(sseResp.Body)
	_ = sseResp.Body.Close()
	if sseResp.StatusCode != http.StatusOK || !strings.Contains(string(sseBytes), `"status":"FINISHED"`) {
		t.Fatalf("SSE response status=%d body=%s", sseResp.StatusCode, string(sseBytes))
	}

	// Verify unauthenticated request is rejected (401), owning user sees SOLVED, and another user sees UNTRIED.
	probOwnResp, _ := userClient.Get(apiBaseURL + "/api/v1/problems?page=1&pageSize=6")
	probOwnBytes, _ := io.ReadAll(probOwnResp.Body)
	_ = probOwnResp.Body.Close()
	if !strings.Contains(string(probOwnBytes), `"userStatus":"SOLVED"`) {
		t.Fatalf("expected SOLVED userStatus for owning user: %s", string(probOwnBytes))
	}

	unauthResp, err := http.Get(apiBaseURL + "/api/v1/problems?page=1&pageSize=6")
	if err != nil {
		t.Fatalf("unauthenticated GET /problems: %v", err)
	}
	_ = unauthResp.Body.Close()
	if unauthResp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("unauthenticated GET /problems status = %d, want 401", unauthResp.StatusCode)
	}

	otherJar, _ := cookiejar.New(nil)
	otherClient := &http.Client{Jar: otherJar, Timeout: 20 * time.Second}
	otherRegBody := `{"username":"e2e_other","password":"e2e_user_pass_1","inviteCode":"` + inviteCode + `"}`
	otherRegResp, err := otherClient.Post(apiBaseURL+"/api/v1/auth/register", "application/json", strings.NewReader(otherRegBody))
	if err != nil {
		t.Fatalf("register e2e_other: %v", err)
	}
	_ = otherRegResp.Body.Close()
	if otherRegResp.StatusCode != http.StatusCreated {
		t.Fatalf("register e2e_other status = %d, want 201", otherRegResp.StatusCode)
	}
	otherProbResp, _ := otherClient.Get(apiBaseURL + "/api/v1/problems?page=1&pageSize=6")
	otherProbBytes, _ := io.ReadAll(otherProbResp.Body)
	_ = otherProbResp.Body.Close()
	if strings.Contains(string(otherProbBytes), `"userStatus":"SOLVED"`) {
		t.Fatalf("other user must not see SOLVED status: %s", string(otherProbBytes))
	}

	// 7. Verify internal /metrics on API & Worker, and 404 on public /metrics.
	pubMetrics, _ := http.Get(apiBaseURL + "/metrics")
	_ = pubMetrics.Body.Close()
	if pubMetrics.StatusCode != http.StatusNotFound {
		t.Fatalf("public /metrics status = %d, want 404", pubMetrics.StatusCode)
	}

	for name, mURL := range map[string]string{
		"api":    "http://" + apiMetricsAddr + "/metrics",
		"worker": "http://" + workerMetricsAddr + "/metrics",
	} {
		mResp, mErr := http.Get(mURL)
		if mErr != nil {
			t.Fatalf("GET %s metrics: %v", name, mErr)
		}
		mBody, _ := io.ReadAll(mResp.Body)
		_ = mResp.Body.Close()
		if mResp.StatusCode != http.StatusOK || !bytes.Contains(mBody, []byte("modern_oj_")) {
			t.Fatalf("%s metrics invalid: status=%d body=%s", name, mResp.StatusCode, string(mBody))
		}
	}

	// 8. Measure 200-request authenticated latency p50 / p95 / p99 on /api/v1/problems (budget: p95 <= 300ms).
	const samples = 200
	durations := make([]time.Duration, 0, samples)
	for i := 0; i < samples; i++ {
		t0 := time.Now()
		r, bErr := userClient.Get(apiBaseURL + "/api/v1/problems?page=1&pageSize=6")
		if bErr != nil {
			t.Fatalf("benchmark req %d: %v", i, bErr)
		}
		_, _ = io.Copy(io.Discard, r.Body)
		_ = r.Body.Close()
		if r.StatusCode != http.StatusOK {
			t.Fatalf("benchmark req %d status = %d, want 200", i, r.StatusCode)
		}
		durations = append(durations, time.Since(t0))
	}
	slices.Sort(durations)
	p50 := durations[samples*50/100]
	p95 := durations[samples*95/100]
	p99 := durations[samples*99/100]
	t.Logf("BENCHMARK /api/v1/problems (n=%d): p50=%s p95=%s p99=%s", samples, p50, p95, p99)
	if p95 > 300*time.Millisecond {
		t.Fatalf("problems API p95 = %s, exceeds 300ms budget", p95)
	}
}
