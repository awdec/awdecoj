// Command worker claims submissions, runs them in go-judge and writes verdicts.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/awdec/modern-oj/internal/version"
	"github.com/awdec/modern-oj/services/judge-worker/internal/config"
	"github.com/awdec/modern-oj/services/judge-worker/internal/judge"
	"github.com/awdec/modern-oj/services/judge-worker/internal/runner"
	"github.com/awdec/modern-oj/services/judge-worker/internal/store"
)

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

	judgeClient := judge.New(cfg.JudgeURL, cfg.JudgeToken)
	judgeVersion, err := waitForJudge(ctx, judgeClient)
	if err != nil {
		return err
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

		process(ctx, logger, cfg, dataStore, judgeClient, claimed)
	}

	logger.Info("judge worker stopped")
	return nil
}

func process(
	parentCtx context.Context,
	logger *slog.Logger,
	cfg config.Config,
	dataStore *store.Store,
	judgeClient *judge.Client,
	claimed *store.ClaimedSubmission,
) {
	logger = logger.With(
		"submission_id", claimed.ID,
		"problem_id", claimed.ProblemID,
		"attempt", claimed.AttemptCount,
	)

	testCases, err := dataStore.TestCases(parentCtx, claimed.ProblemID)
	if err != nil {
		logger.Error("load test cases; lease will expire for retry", "error", err)
		return
	}
	logger.Info("judging submission", "test_count", len(testCases))

	judgeCtx, cancelJudge := context.WithCancel(parentCtx)
	var heartbeat sync.WaitGroup
	lostLease := make(chan struct{})
	heartbeat.Add(1)
	go func() {
		defer heartbeat.Done()
		extendLease(judgeCtx, cfg, logger, dataStore, claimed, lostLease, cancelJudge)
	}()

	outcome, judgeErr := runner.Run(
		judgeCtx,
		judgeClient,
		claimed.SourceCode,
		toRunnerTests(testCases),
		claimed.TimeLimitMs,
		claimed.MemoryLimitMb,
	)
	cancelJudge()
	heartbeat.Wait()

	select {
	case <-lostLease:
		logger.Warn("lease lost; discarding result")
		return
	default:
	}

	if parentCtx.Err() != nil {
		logger.Warn("worker shutting down; leaving submission for retry")
		return
	}
	if judgeErr != nil {
		logger.Error("judge failed; lease will expire for retry", "error", judgeErr)
		return
	}

	finishCtx, cancelFinish := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelFinish()

	finished, err := dataStore.Finish(finishCtx, store.FinishParams{
		ID:          claimed.ID,
		ClaimToken:  claimed.ClaimToken,
		Verdict:     outcome.Verdict,
		PassedCount: outcome.PassedCount,
		TotalCount:  outcome.TotalCount,
		TimeMs:      outcome.TimeMs,
		MemoryKb:    outcome.MemoryKb,
		CompileLog:  outcome.CompileLog,
	})
	if err != nil {
		logger.Error("write verdict", "error", err)
		return
	}
	if !finished {
		logger.Warn("claim was superseded; verdict not written")
		return
	}

	logger.Info("submission finished",
		"verdict", outcome.Verdict,
		"passed", outcome.PassedCount,
		"total", outcome.TotalCount,
		"time_ms", pointerValue(outcome.TimeMs),
		"memory_kb", pointerValue(outcome.MemoryKb),
	)
}

func extendLease(
	ctx context.Context,
	cfg config.Config,
	logger *slog.Logger,
	dataStore *store.Store,
	claimed *store.ClaimedSubmission,
	lostLease chan struct{},
	cancelJudge context.CancelFunc,
) {
	interval := time.Duration(cfg.LeaseSeconds) * time.Second / 3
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
			ok, err := dataStore.ExtendLease(extendCtx, claimed.ID, claimed.ClaimToken, cfg.LeaseSeconds)
			cancel()
			if err != nil || !ok {
				if err != nil {
					logger.Error("extend lease", "error", err)
				} else {
					logger.Warn("extend lease affected no rows")
				}
				close(lostLease)
				cancelJudge()
				return
			}
		}
	}
}

func toRunnerTests(testCases []store.TestCase) []runner.TestCase {
	tests := make([]runner.TestCase, 0, len(testCases))
	for _, testCase := range testCases {
		tests = append(tests, runner.TestCase{
			Ordinal: testCase.Ordinal,
			Input:   testCase.Input,
			Output:  testCase.Output,
		})
	}
	return tests
}

func waitForJudge(ctx context.Context, client *judge.Client) (judge.VersionInfo, error) {
	var lastErr error
	for attempt := 0; attempt < 10; attempt++ {
		if ctx.Err() != nil {
			return judge.VersionInfo{}, ctx.Err()
		}
		versionCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		info, err := client.Version(versionCtx)
		cancel()
		if err == nil {
			return info, nil
		}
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
