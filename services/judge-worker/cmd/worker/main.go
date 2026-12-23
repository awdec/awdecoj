// Command worker claims submissions, runs them in go-judge and writes verdicts.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"sync"
	"syscall"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/redisclient"
	"github.com/awdec/modern-oj/internal/version"
	"github.com/awdec/modern-oj/services/judge-worker/internal/config"
	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
	"github.com/awdec/modern-oj/services/judge-worker/internal/runner"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
	"github.com/awdec/modern-oj/services/judge-worker/internal/testsetcache"
)

type testSetLoader interface {
	Load(ctx context.Context, params testsetcache.Params) (*testsetcache.CachedTestSet, error)
}

type submissionStore interface {
	TestSetManifests(ctx context.Context, testSetID uuid.UUID) ([]store.TestSetManifest, error)
	UpdateStage(ctx context.Context, id uuid.UUID, claimToken pgtype.UUID, status string, currentCase int32) (bool, error)
	ExtendLease(ctx context.Context, id uuid.UUID, claimToken pgtype.UUID, leaseSeconds int32) (bool, error)
	Finish(ctx context.Context, params store.FinishParams) (bool, error)
}

func main() {
	if err := run(); err != nil {
		slog.Error("judge worker exited with error", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With(
		"service", version.Worker,
		"worker_id", cfg.WorkerID,
		"version", version.Version,
	)
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	dataStore, err := store.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	defer dataStore.Close()
	dataStore.SetWorkerID(cfg.WorkerID)

	objectConfig, err := objstore.ConfigFromEnv()
	if err != nil {
		return fmt.Errorf("load object storage config: %w", err)
	}
	objects, err := objstore.New(objectConfig)
	if err != nil {
		return fmt.Errorf("open object storage: %w", err)
	}
	cache, err := testsetcache.New(cfg.TestSetCacheDir, objects, cfg.TestSetCacheMaxBytes)
	if err != nil {
		return fmt.Errorf("open test-set cache: %w", err)
	}

	var redisPub *redisclient.Client
	var scheduler *streamScheduler
	if cfg.RedisURL != "" {
		rc, redisErr := redisclient.New(cfg.RedisURL)
		if redisErr != nil {
			return fmt.Errorf("parse REDIS_URL: %w", redisErr)
		}
		redisPub = rc
		scheduler = newStreamScheduler(rc, cfg.WorkerID, time.Duration(cfg.LeaseSeconds)*time.Second)
		scheduler.Init(ctx, logger)
	}

	judgeClient := judge.New(cfg.JudgeURL, cfg.JudgeToken)
	judgeVersion, err := waitForJudge(ctx, judgeClient)
	if err != nil {
		return err
	}

	metrics := newWorkerMetrics()
	var metricsServer *http.Server
	if cfg.MetricsAddr != "" {
		mux := http.NewServeMux()
		mux.HandleFunc("GET /metrics", metrics.handler())
		metricsServer = &http.Server{
			Addr:              cfg.MetricsAddr,
			Handler:           mux,
			ReadHeaderTimeout: 5 * time.Second,
			WriteTimeout:      10 * time.Second,
		}
		go func() {
			logger.Info("worker metrics listening", "addr", cfg.MetricsAddr)
			if mErr := metricsServer.ListenAndServe(); mErr != nil && !errors.Is(mErr, http.ErrServerClosed) {
				logger.Error("worker metrics server failed", "error", mErr)
			}
		}()
		defer func() {
			shutCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = metricsServer.Shutdown(shutCtx)
		}()
	}

	logger.Info("judge worker started",
		"judge_url", cfg.JudgeURL,
		"judge_version", judgeVersion.BuildVersion,
		"poll_interval", cfg.PollInterval.String(),
		"lease_seconds", cfg.LeaseSeconds,
		"max_attempts", cfg.MaxAttempts,
	)

	for {
		if ctx.Err() != nil {
			break
		}

		sampleClaim, sampleErr := dataStore.ClaimSampleRun(ctx, cfg.LeaseSeconds)
		if sampleErr != nil {
			if ctx.Err() != nil {
				break
			}
			logger.Error("claim sample run", "error", sampleErr)
		} else if sampleClaim != nil {
			metrics.sampleRunsTotal.Add(1)
			processSampleRun(ctx, logger, dataStore, judgeClient, cache, sampleClaim)
			continue
		}

		verifyClaim, verifyErr := dataStore.ClaimSolutionVerification(ctx, cfg.LeaseSeconds)
		if verifyErr != nil {
			if ctx.Err() != nil {
				break
			}
			logger.Error("claim solution verification", "error", verifyErr)
		} else if verifyClaim != nil {
			processSolutionVerification(ctx, logger, cfg, dataStore, judgeClient, cache, verifyClaim, judgeVersion.BuildVersion)
			continue
		}

		if scheduler != nil {
			streamClaim, ackFn := scheduler.Next(ctx, logger, func(claimCtx context.Context, id uuid.UUID) (*store.ClaimedSubmission, error) {
				return dataStore.ClaimByID(claimCtx, id, cfg.LeaseSeconds, cfg.MaxAttempts)
			})
			if streamClaim != nil {
				metrics.claimedTotal.Add(1)
				process(ctx, logger, cfg, dataStore, judgeClient, cache, redisPub, metrics, streamClaim, judgeVersion.BuildVersion)
				ackFn()
				continue
			}
		}

		claimed, err := dataStore.Claim(ctx, cfg.LeaseSeconds, cfg.MaxAttempts)
		if err != nil {
			if ctx.Err() != nil {
				break
			}
			logger.Error("claim submission", "error", err)
			sleep(ctx, cfg.PollInterval)
			continue
		}
		if claimed == nil {
			sleep(ctx, cfg.PollInterval)
			continue
		}

		metrics.claimedTotal.Add(1)
		process(ctx, logger, cfg, dataStore, judgeClient, cache, redisPub, metrics, claimed, judgeVersion.BuildVersion)
	}

	logger.Info("judge worker stopped")
	return nil
}

func process(
	parentCtx context.Context,
	logger *slog.Logger,
	cfg config.Config,
	dataStore submissionStore,
	judgeClient runner.Client,
	cache testSetLoader,
	redisPub *redisclient.Client,
	metrics *workerMetrics,
	claimed *store.ClaimedSubmission,
	judgeBuildVersion string,
) {
	startedAt := time.Now()
	logger = logger.With(
		"submission_id", claimed.ID,
		"problem_id", claimed.ProblemID,
		"language", claimed.Language,
		"attempt", claimed.AttemptCount,
	)

	publishEvent := func(event redisclient.SubmissionEvent) {
		if redisPub == nil {
			return
		}
		pubCtx, cancelPub := context.WithTimeout(context.Background(), time.Second)
		defer cancelPub()
		if pubErr := redisclient.PublishSubmissionEvent(pubCtx, redisPub, event); pubErr != nil {
			logger.Warn("publish submission event failed", "error", pubErr)
		}
	}

	publishEvent(redisclient.SubmissionEvent{
		SubmissionID: claimed.ID,
		Status:       runner.StageCompiling,
		TotalCount:   claimed.TotalCount,
		CurrentCase:  0,
	})

	judgeCtx, cancelJudge := context.WithCancel(parentCtx)
	var (
		heartbeat sync.WaitGroup
		lostOnce  sync.Once
		lostLease = make(chan struct{})
	)
	markLeaseLost := func() {
		lostOnce.Do(func() {
			close(lostLease)
			cancelJudge()
		})
	}

	heartbeat.Add(1)
	go func() {
		defer heartbeat.Done()
		extendLeaseLoop(judgeCtx, cfg.LeaseSeconds, logger, func(extendCtx context.Context) (bool, error) {
			return dataStore.ExtendLease(extendCtx, claimed.ID, claimed.ClaimToken, cfg.LeaseSeconds)
		}, markLeaseLost)
	}()

	cached, err := loadCachedTestSet(judgeCtx, cache, dataStore, claimed.TestSetID, claimed.TestSetSHA256, claimed.TestSetStorageKey)
	if err != nil {
		cancelJudge()
		heartbeat.Wait()
		logger.Error("load cached test set; lease will expire for retry", "error", err)
		return
	}
	defer cached.Release()
	logger.Info("judging submission", "test_count", len(cached.Cases), "testset_id", claimed.TestSetID)

	checkerSpec, _, chkErr := runner.NormalizeCheckerConfig(claimed.CheckerType, claimed.CheckerConfig)
	if chkErr != nil {
		logger.Warn("invalid submission checker config; falling back to standard", "error", chkErr)
		checkerSpec = runner.DefaultChecker()
	}

	outcome, judgeErr := runner.RunSubmission(judgeCtx, judgeClient, runner.RunParams{
		Language:      claimed.Language,
		JudgeMode:     claimed.JudgeMode,
		SourceCode:    claimed.SourceCode,
		TestCases:     toRunnerTests(cached.Cases),
		TimeLimitMs:   claimed.TimeLimitMs,
		MemoryLimitMb: claimed.MemoryLimitMb,
		Checker:       checkerSpec,
		OnStage: func(stage string, currentCase int32) {
			stageCtx, cancelStage := context.WithTimeout(judgeCtx, 3*time.Second)
			ok, stageErr := dataStore.UpdateStage(stageCtx, claimed.ID, claimed.ClaimToken, stage, currentCase)
			cancelStage()
			if stageErr == nil && !ok {
				logger.Warn("stage update detected superseded claim")
				markLeaseLost()
				return
			}
			if stageErr == nil && ok {
				publishEvent(redisclient.SubmissionEvent{
					SubmissionID: claimed.ID,
					Status:       stage,
					TotalCount:   claimed.TotalCount,
					CurrentCase:  currentCase,
				})
			}
		},
	})
	cancelJudge()
	heartbeat.Wait()

	select {
	case <-lostLease:
		if metrics != nil {
			metrics.leaseLostTotal.Add(1)
		}
		logger.Warn("lease lost; discarding result")
		return
	default:
	}

	if parentCtx.Err() != nil {
		logger.Warn("worker shutting down; leaving submission for retry")
		return
	}
	if judgeErr != nil {
		if metrics != nil {
			metrics.sandboxErrorsTotal.Add(1)
		}
		logger.Error("judge failed; lease will expire for retry", "error", judgeErr)
		return
	}

	finishCtx, cancelFinish := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelFinish()

	envVersion := fmt.Sprintf("go-judge-%s/%s", judgeBuildVersion, claimed.Language)
	var passedPtr *int32
	if claimed.JudgeMode != runner.JudgeModeICPC {
		passedVal := outcome.PassedCount
		passedPtr = &passedVal
	}
	finished, err := dataStore.Finish(finishCtx, store.FinishParams{
		ID:              claimed.ID,
		ClaimToken:      claimed.ClaimToken,
		Verdict:         outcome.Verdict,
		PassedCount:     passedPtr,
		Score:           outcome.Score,
		TotalCount:      outcome.TotalCount,
		CurrentCase:     outcome.ExecutedCount,
		TimeMs:          outcome.TimeMs,
		MemoryKb:        outcome.MemoryKb,
		CompileLog:      outcome.CompileLog,
		JudgeEnvVersion: &envVersion,
		TestResults:     toStoreTestResults(outcome.TestResults),
	})
	if err != nil {
		logger.Error("write verdict", "error", err)
		return
	}
	if !finished {
		logger.Warn("claim was superseded; verdict not written")
		return
	}
	if metrics != nil {
		metrics.recordVerdict(outcome.Verdict, time.Since(startedAt))
	}

	verdictCopy := outcome.Verdict
	publishEvent(redisclient.SubmissionEvent{
		SubmissionID: claimed.ID,
		Status:       "FINISHED",
		Verdict:      &verdictCopy,
		PassedCount:  outcome.PassedCount,
		TotalCount:   outcome.TotalCount,
		CurrentCase:  outcome.TotalCount,
		TimeMs:       outcome.TimeMs,
		MemoryKb:     outcome.MemoryKb,
	})

	logger.Info("submission finished",
		"verdict", outcome.Verdict,
		"passed", outcome.PassedCount,
		"total", outcome.TotalCount,
		"time_ms", pointerValue(outcome.TimeMs),
		"memory_kb", pointerValue(outcome.MemoryKb),
	)
}

func processSampleRun(
	parentCtx context.Context,
	logger *slog.Logger,
	dataStore *store.Store,
	judgeClient runner.Client,
	cache testSetLoader,
	claimed *store.ClaimedSampleRun,
) {
	logger = logger.With(
		"sample_run_id", claimed.ID,
		"problem_id", claimed.ProblemID,
		"language", claimed.Language,
	)

	var cases []runner.SampleInputCase
	checkerSpec := runner.DefaultChecker()
	if claimed.CustomInput != nil {
		cases = []runner.SampleInputCase{{
			Ordinal:        1,
			Input:          *claimed.CustomInput,
			ExpectedOutput: nil,
		}}
	} else {
		active, err := dataStore.ActiveTestSet(parentCtx, claimed.ProblemID)
		if err != nil {
			logger.Error("get active test set for samples", "error", err)
			return
		}
		if parsed, _, chkErr := runner.NormalizeCheckerConfig(active.CheckerType, active.CheckerConfig); chkErr == nil {
			checkerSpec = parsed
		}
		cached, err := loadCachedTestSet(parentCtx, cache, dataStore, active.ID, active.ArchiveSHA256, active.StorageKey)
		if err != nil {
			logger.Error("load public samples from cache", "error", err)
			return
		}
		defer cached.Release()
		for _, row := range cached.Cases {
			if !row.IsSample {
				continue
			}
			expected := row.Output
			cases = append(cases, runner.SampleInputCase{
				Ordinal: row.Ordinal, Input: row.Input, ExpectedOutput: &expected,
			})
		}
	}

	outcome, err := runner.RunSamples(parentCtx, judgeClient, runner.SampleRunParams{
		Language:      claimed.Language,
		SourceCode:    claimed.SourceCode,
		Cases:         cases,
		TimeLimitMs:   claimed.TimeLimitMs,
		MemoryLimitMb: claimed.MemoryLimitMb,
		Checker:       checkerSpec,
	})
	if err != nil {
		logger.Error("sample run failed", "error", err)
		return
	}

	finishCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := dataStore.FinishSampleRun(finishCtx, store.FinishSampleRunParams{
		ID:         claimed.ID,
		ClaimToken: claimed.ClaimToken,
		Verdict:    outcome.Verdict,
		CompileLog: outcome.CompileLog,
		Cases:      outcome.Cases,
	}); err != nil {
		logger.Error("finish sample run", "error", err)
		return
	}
	logger.Info("sample run finished", "verdict", outcome.Verdict, "cases", len(outcome.Cases))
}

type verificationStore interface {
	TestSetManifests(ctx context.Context, testSetID uuid.UUID) ([]store.TestSetManifest, error)
	ExtendSolutionVerificationLease(ctx context.Context, id uuid.UUID, claimToken pgtype.UUID, leaseSeconds int32) (bool, error)
	FinishSolutionVerification(ctx context.Context, params store.FinishSolutionVerificationParams) (bool, error)
}

func processSolutionVerification(
	parentCtx context.Context,
	logger *slog.Logger,
	cfg config.Config,
	dataStore verificationStore,
	judgeClient runner.Client,
	cache testSetLoader,
	claimed *store.ClaimedSolutionVerification,
	judgeBuildVersion string,
) {
	logger = logger.With(
		"verification_id", claimed.ID,
		"problem_id", claimed.ProblemID,
		"testset_id", claimed.TestSetID,
		"language", claimed.Language,
	)

	judgeCtx, cancelJudge := context.WithCancel(parentCtx)
	var (
		heartbeat sync.WaitGroup
		lostOnce  sync.Once
		lostLease = make(chan struct{})
	)
	markLeaseLost := func() {
		lostOnce.Do(func() {
			close(lostLease)
			cancelJudge()
		})
	}

	heartbeat.Add(1)
	go func() {
		defer heartbeat.Done()
		extendLeaseLoop(judgeCtx, cfg.LeaseSeconds, logger, func(extendCtx context.Context) (bool, error) {
			return dataStore.ExtendSolutionVerificationLease(extendCtx, claimed.ID, claimed.ClaimToken, cfg.LeaseSeconds)
		}, markLeaseLost)
	}()

	cached, err := loadCachedTestSet(judgeCtx, cache, dataStore, claimed.TestSetID, claimed.TestSetSHA256, claimed.TestSetStorageKey)
	if err != nil {
		cancelJudge()
		heartbeat.Wait()
		logger.Error("load cached test set for verification; lease will expire for retry", "error", err)
		return
	}
	defer cached.Release()

	checkerSpec, _, chkErr := runner.NormalizeCheckerConfig(claimed.CheckerType, claimed.CheckerConfig)
	if chkErr != nil {
		logger.Warn("invalid verification checker config; falling back to standard", "error", chkErr)
		checkerSpec = runner.DefaultChecker()
	}

	outcome, judgeErr := runner.RunSubmission(judgeCtx, judgeClient, runner.RunParams{
		Language:      claimed.Language,
		SourceCode:    claimed.SourceCode,
		TestCases:     toRunnerTests(cached.Cases),
		TimeLimitMs:   claimed.TimeLimitMs,
		MemoryLimitMb: claimed.MemoryLimitMb,
		Checker:       checkerSpec,
	})
	cancelJudge()
	heartbeat.Wait()

	select {
	case <-lostLease:
		logger.Warn("verification lease lost; discarding result")
		return
	default:
	}
	if parentCtx.Err() != nil {
		logger.Warn("worker shutting down; leaving verification for retry")
		return
	}
	if judgeErr != nil {
		logger.Error("solution verification failed; lease will expire for retry", "error", judgeErr)
		return
	}

	finishCtx, cancelFinish := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelFinish()

	envVersion := fmt.Sprintf("go-judge-%s/%s", judgeBuildVersion, claimed.Language)
	if _, err := dataStore.FinishSolutionVerification(finishCtx, store.FinishSolutionVerificationParams{
		ID:              claimed.ID,
		ClaimToken:      claimed.ClaimToken,
		Verdict:         outcome.Verdict,
		PassedCount:     outcome.PassedCount,
		TotalCount:      outcome.TotalCount,
		MaxTimeMs:       outcome.TimeMs,
		MaxMemoryKb:     outcome.MemoryKb,
		CompileLog:      outcome.CompileLog,
		JudgeEnvVersion: &envVersion,
		Cases:           toVerificationCases(outcome.TestResults),
	}); err != nil {
		logger.Error("finish solution verification", "error", err)
		return
	}
	logger.Info("solution verification finished", "verdict", outcome.Verdict, "passed", outcome.PassedCount, "total", outcome.TotalCount)
}

type verificationCaseJSON struct {
	Ordinal  int32  `json:"ordinal"`
	IsSample bool   `json:"isSample"`
	Verdict  string `json:"verdict"`
	TimeMs   int32  `json:"timeMs"`
	MemoryKb int32  `json:"memoryKb"`
}

func toVerificationCases(results []runner.TestResult) []verificationCaseJSON {
	out := make([]verificationCaseJSON, 0, len(results))
	for _, item := range results {
		out = append(out, verificationCaseJSON{
			Ordinal:  item.Ordinal,
			IsSample: item.IsSample,
			Verdict:  item.Verdict,
			TimeMs:   item.TimeMs,
			MemoryKb: item.MemoryKb,
		})
	}
	return out
}

func extendLeaseLoop(
	ctx context.Context,
	leaseSeconds int32,
	logger *slog.Logger,
	extendFn func(context.Context) (bool, error),
	onLeaseLost func(),
) {
	interval := time.Duration(leaseSeconds) * time.Second / 3
	if interval < time.Second {
		interval = time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			extendCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			ok, err := extendFn(extendCtx)
			cancel()
			if err != nil || !ok {
				if err != nil {
					logger.Error("extend lease", "error", err)
				} else {
					logger.Warn("extend lease affected no rows")
				}
				onLeaseLost()
				return
			}
		}
	}
}

type manifestStore interface {
	TestSetManifests(ctx context.Context, testSetID uuid.UUID) ([]store.TestSetManifest, error)
}

func loadCachedTestSet(
	ctx context.Context,
	cache testSetLoader,
	dataStore manifestStore,
	testSetID uuid.UUID,
	archiveSHA256 string,
	storageKey string,
) (*testsetcache.CachedTestSet, error) {
	rows, err := dataStore.TestSetManifests(ctx, testSetID)
	if err != nil {
		return nil, err
	}
	params := testsetcache.Params{TestSetID: testSetID, ArchiveSHA256: archiveSHA256, StorageKey: storageKey}
	for _, row := range rows {
		params.Manifests = append(params.Manifests, testsetcache.Manifest{
			Ordinal: row.Ordinal, IsSample: row.IsSample,
			InputSHA256: row.InputSHA256, OutputSHA256: row.OutputSHA256,
		})
	}
	return cache.Load(ctx, params)
}

func toRunnerTests(testCases []testsetcache.Case) []runner.TestCase {
	tests := make([]runner.TestCase, 0, len(testCases))
	for _, testCase := range testCases {
		tests = append(tests, runner.TestCase{
			Ordinal:  testCase.Ordinal,
			IsSample: testCase.IsSample,
			Input:    testCase.Input,
			Output:   testCase.Output,
		})
	}
	return tests
}

func toStoreTestResults(results []runner.TestResult) []store.TestResult {
	out := make([]store.TestResult, 0, len(results))
	for _, item := range results {
		out = append(out, store.TestResult{
			Ordinal:  item.Ordinal,
			IsSample: item.IsSample,
			Verdict:  item.Verdict,
			TimeMs:   item.TimeMs,
			MemoryKb: item.MemoryKb,
		})
	}
	return out
}

func validateJudgeConfig(info judge.ConfigInfo) error {
	config := info.RunnerConfig
	if !config.Seccomp {
		return fmt.Errorf("go-judge seccomp is disabled")
	}
	if config.CgroupType != 1 && config.CgroupType != 2 {
		return fmt.Errorf("go-judge cgroup is unavailable")
	}
	for _, controller := range []string{"memory", "pids"} {
		if !slices.Contains(config.CgroupControllers, controller) {
			return fmt.Errorf("go-judge cgroup %q controller is unavailable", controller)
		}
	}
	if !config.MemorySwapLimitEnabled {
		return fmt.Errorf("go-judge memory swap limit is unavailable")
	}
	return nil
}

func waitForJudge(ctx context.Context, client *judge.Client) (judge.VersionInfo, error) {
	var lastErr error
	for attempt := 0; attempt < 10; attempt++ {
		if ctx.Err() != nil {
			return judge.VersionInfo{}, ctx.Err()
		}
		versionCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		info, err := client.Version(versionCtx)
		if err == nil {
			judgeConfig, configErr := client.Config(versionCtx)
			cancel()
			if configErr != nil {
				return judge.VersionInfo{}, fmt.Errorf("read go-judge config: %w", configErr)
			}
			if configErr = validateJudgeConfig(judgeConfig); configErr != nil {
				return judge.VersionInfo{}, configErr
			}
			return info, nil
		}
		cancel()
		lastErr = err
		sleep(ctx, time.Second)
	}
	return judge.VersionInfo{}, fmt.Errorf("go-judge is not reachable: %w", lastErr)
}

func sleep(ctx context.Context, duration time.Duration) {
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-ctx.Done():
	case <-timer.C:
	}
}

func pointerValue(value *int32) any {
	if value == nil {
		return nil
	}
	return *value
}
