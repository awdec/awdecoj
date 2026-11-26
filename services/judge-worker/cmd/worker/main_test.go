package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/awdec/modern-oj/services/judge-worker/internal/config"
	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
	"github.com/awdec/modern-oj/services/judge-worker/internal/testsetcache"
)

func validJudgeConfig() judge.ConfigInfo {
	return judge.ConfigInfo{RunnerConfig: judge.RunnerConfigInfo{
		CgroupControllers:      []string{"memory", "pids"},
		CgroupType:             2,
		Seccomp:                true,
		MemorySwapLimitEnabled: true,
	}}
}

func TestValidateJudgeConfig(t *testing.T) {
	if err := validateJudgeConfig(validJudgeConfig()); err != nil {
		t.Fatalf("valid config rejected: %v", err)
	}

	tests := []struct {
		name   string
		mutate func(*judge.ConfigInfo)
	}{
		{"seccomp disabled", func(c *judge.ConfigInfo) { c.RunnerConfig.Seccomp = false }},
		{"cgroup unavailable", func(c *judge.ConfigInfo) { c.RunnerConfig.CgroupType = 0 }},
		{"memory controller missing", func(c *judge.ConfigInfo) { c.RunnerConfig.CgroupControllers = []string{"pids"} }},
		{"pids controller missing", func(c *judge.ConfigInfo) { c.RunnerConfig.CgroupControllers = []string{"memory"} }},
		{"swap limit unavailable", func(c *judge.ConfigInfo) { c.RunnerConfig.MemorySwapLimitEnabled = false }},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			cfg := validJudgeConfig()
			test.mutate(&cfg)
			if err := validateJudgeConfig(cfg); err == nil {
				t.Fatal("unsafe config must be rejected")
			}
		})
	}
}

type fakeWorkerStore struct {
	mu          sync.Mutex
	stageOK     bool
	extendOK    bool
	extendErr   error
	finishOK    bool
	finishErr   error
	finishCalls []store.FinishParams
	extendCalls int
}

func (f *fakeWorkerStore) TestSetManifests(_ context.Context, _ uuid.UUID) ([]store.TestSetManifest, error) {
	return nil, nil
}

type fakeTestSetCache struct {
	cases []testsetcache.Case
	err   error
}

func (f *fakeTestSetCache) Load(context.Context, testsetcache.Params) (*testsetcache.CachedTestSet, error) {
	if f.err != nil {
		return nil, f.err
	}
	return &testsetcache.CachedTestSet{Cases: f.cases}, nil
}

func newFakeTestSetCache() *fakeTestSetCache {
	return &fakeTestSetCache{cases: []testsetcache.Case{{Ordinal: 1, Input: "1 2\n", Output: "3\n"}}}
}

func (f *fakeWorkerStore) UpdateStage(_ context.Context, _ uuid.UUID, _ pgtype.UUID, _ string, _ int32) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.stageOK && !f.extendOK {
		return false, nil
	}
	return true, nil
}

func (f *fakeWorkerStore) ExtendLease(_ context.Context, _ uuid.UUID, _ pgtype.UUID, _ int32) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.extendCalls++
	return f.extendOK, f.extendErr
}

func (f *fakeWorkerStore) Finish(_ context.Context, params store.FinishParams) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.finishCalls = append(f.finishCalls, params)
	return f.finishOK, f.finishErr
}

type fakeJudgeClient struct {
	runFn func(ctx context.Context, req judge.Request) ([]judge.Result, error)
}

func (f *fakeJudgeClient) Run(ctx context.Context, req judge.Request) ([]judge.Result, error) {
	return f.runFn(ctx, req)
}

func (f *fakeJudgeClient) DeleteFile(_ context.Context, _ string) error {
	return nil
}

func sampleClaimedSubmission() *store.ClaimedSubmission {
	token := uuid.MustParse("11111111-2222-3333-4444-555555555555")
	return &store.ClaimedSubmission{
		ID:                uuid.MustParse("9f3d53a4-0ea1-4f98-a053-99bc1e1c688f"),
		ProblemID:         1,
		Language:          "cpp20",
		SourceCode:        "int main(){return 0;}",
		AttemptCount:      1,
		ClaimToken:        pgtype.UUID{Bytes: token, Valid: true},
		TimeLimitMs:       1000,
		MemoryLimitMb:     256,
		TestSetID:         uuid.MustParse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"),
		TestSetSHA256:     "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
		TestSetStorageKey: "testsets/example/archive.zip",
	}
}

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestProcessCancelsRunAndSkipsFinishWhenLeaseLost(t *testing.T) {
	dataStore := &fakeWorkerStore{
		extendOK: false,
		finishOK: true,
	}

	canceled := make(chan struct{})
	client := &fakeJudgeClient{
		runFn: func(ctx context.Context, _ judge.Request) ([]judge.Result, error) {
			<-ctx.Done()
			close(canceled)
			return nil, ctx.Err()
		},
	}

	cfg := config.Config{LeaseSeconds: 1}
	metrics := newWorkerMetrics()
	process(context.Background(), discardLogger(), cfg, dataStore, client, newFakeTestSetCache(), nil, metrics, sampleClaimedSubmission(), "v1.14.1")

	select {
	case <-canceled:
	case <-time.After(3 * time.Second):
		t.Fatal("judge execution was not canceled after lease loss")
	}

	dataStore.mu.Lock()
	defer dataStore.mu.Unlock()
	if dataStore.extendCalls == 0 {
		t.Fatal("expected ExtendLease to be called")
	}
	if len(dataStore.finishCalls) != 0 {
		t.Fatalf("Finish must not be called after losing lease; got %d calls", len(dataStore.finishCalls))
	}
}

func TestProcessLeavesSubmissionForRetryOnJudgeSystemError(t *testing.T) {
	dataStore := &fakeWorkerStore{
		extendOK: true,
		finishOK: true,
	}
	client := &fakeJudgeClient{
		runFn: func(_ context.Context, _ judge.Request) ([]judge.Result, error) {
			return nil, errors.New("sandbox unreachable")
		},
	}

	process(context.Background(), discardLogger(), config.Config{LeaseSeconds: 60}, dataStore, client, newFakeTestSetCache(), nil, newWorkerMetrics(), sampleClaimedSubmission(), "v1.14.1")

	dataStore.mu.Lock()
	defer dataStore.mu.Unlock()
	if len(dataStore.finishCalls) != 0 {
		t.Fatalf("Finish must not be called on transient judge error; got %d calls", len(dataStore.finishCalls))
	}
}

func TestProcessHandlesSupersededClaimOnFinish(t *testing.T) {
	dataStore := &fakeWorkerStore{
		extendOK: true,
		finishOK: false,
	}

	call := 0
	client := &fakeJudgeClient{
		runFn: func(_ context.Context, _ judge.Request) ([]judge.Result, error) {
			call++
			if call == 1 {
				return []judge.Result{{
					Status:     judge.StatusAccepted,
					ExitStatus: 0,
					FileIDs:    map[string]string{"a": "cached-bin"},
				}}, nil
			}
			return []judge.Result{{
				Status:     judge.StatusAccepted,
				ExitStatus: 0,
				Time:       int64(4 * time.Millisecond),
				Memory:     1024 * 1024,
				Files:      map[string]string{"stdout": "3\n"},
			}}, nil
		},
	}

	claimed := sampleClaimedSubmission()
	metrics := newWorkerMetrics()
	metrics.recordVerdict("AC", 15*time.Millisecond)
	process(context.Background(), discardLogger(), config.Config{LeaseSeconds: 60}, dataStore, client, newFakeTestSetCache(), nil, metrics, claimed, "v1.14.1")

	rec := httptest.NewRecorder()
	metrics.handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `modern_oj_worker_verdicts_total{verdict="AC"} 1`) {
		t.Fatalf("metrics output unexpected: %s", rec.Body.String())
	}

	dataStore.mu.Lock()
	defer dataStore.mu.Unlock()
	if len(dataStore.finishCalls) != 1 {
		t.Fatalf("finishCalls = %d, want 1", len(dataStore.finishCalls))
	}
	if dataStore.finishCalls[0].ClaimToken != claimed.ClaimToken {
		t.Error("Finish must forward exact claim_token for optimistic guard")
	}
	if dataStore.finishCalls[0].Verdict != "AC" {
		t.Errorf("verdict = %q, want AC", dataStore.finishCalls[0].Verdict)
	}
}

type fakeVerificationStore struct {
	mu          sync.Mutex
	extendOK    bool
	finishCalls []store.FinishSolutionVerificationParams
}

func (f *fakeVerificationStore) TestSetManifests(_ context.Context, _ uuid.UUID) ([]store.TestSetManifest, error) {
	return nil, nil
}

func (f *fakeVerificationStore) ExtendSolutionVerificationLease(_ context.Context, _ uuid.UUID, _ pgtype.UUID, _ int32) (bool, error) {
	return f.extendOK, nil
}

func (f *fakeVerificationStore) FinishSolutionVerification(_ context.Context, params store.FinishSolutionVerificationParams) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.finishCalls = append(f.finishCalls, params)
	return true, nil
}

func TestProcessSolutionVerificationRecordsResultsAndGuardsLease(t *testing.T) {
	token := uuid.MustParse("11111111-2222-3333-4444-555555555555")
	claimed := &store.ClaimedSolutionVerification{
		ID:                uuid.MustParse("22222222-2222-3333-4444-555555555555"),
		ProblemID:         1,
		TestSetID:         uuid.MustParse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"),
		Language:          "cpp20",
		SourceCode:        "int main(){return 0;}",
		TimeLimitMs:       1000,
		MemoryLimitMb:     256,
		ClaimToken:        pgtype.UUID{Bytes: token, Valid: true},
		TestSetSHA256:     "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
		TestSetStorageKey: "testsets/example/archive.zip",
	}

	call := 0
	client := &fakeJudgeClient{
		runFn: func(_ context.Context, _ judge.Request) ([]judge.Result, error) {
			call++
			if call == 1 {
				return []judge.Result{{
					Status:     judge.StatusAccepted,
					ExitStatus: 0,
					FileIDs:    map[string]string{"a": "cached-bin"},
				}}, nil
			}
			return []judge.Result{{
				Status:     judge.StatusAccepted,
				ExitStatus: 0,
				Time:       int64(4 * time.Millisecond),
				Memory:     2048 * 1024,
				Files:      map[string]string{"stdout": "3\n"},
			}}, nil
		},
	}

	vs := &fakeVerificationStore{extendOK: true}
	processSolutionVerification(context.Background(), discardLogger(), config.Config{LeaseSeconds: 60}, vs, client, newFakeTestSetCache(), claimed, "v1.14.1")
	if len(vs.finishCalls) != 1 || vs.finishCalls[0].Verdict != "AC" || vs.finishCalls[0].PassedCount != 1 {
		t.Fatalf("unexpected verification finishCalls: %+v", vs.finishCalls)
	}

	// Lease loss cancels execution and skips FinishSolutionVerification.
	vsLost := &fakeVerificationStore{extendOK: false}
	lostClient := &fakeJudgeClient{
		runFn: func(ctx context.Context, _ judge.Request) ([]judge.Result, error) {
			<-ctx.Done()
			return nil, ctx.Err()
		},
	}
	processSolutionVerification(context.Background(), discardLogger(), config.Config{LeaseSeconds: 1}, vsLost, lostClient, newFakeTestSetCache(), claimed, "v1.14.1")
	if len(vsLost.finishCalls) != 0 {
		t.Fatalf("FinishSolutionVerification must not be called on lease loss: %+v", vsLost.finishCalls)
	}
}
