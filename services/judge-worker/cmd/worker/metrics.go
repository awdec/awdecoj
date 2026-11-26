package main

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type workerMetrics struct {
	claimedTotal       atomic.Int64
	sampleRunsTotal    atomic.Int64
	sandboxErrorsTotal atomic.Int64
	leaseLostTotal     atomic.Int64
	durationNanosSum   atomic.Int64
	durationCount      atomic.Int64

	mu       sync.Mutex
	verdicts map[string]int64
}

func newWorkerMetrics() *workerMetrics {
	return &workerMetrics{
		verdicts: make(map[string]int64),
	}
}

func (m *workerMetrics) recordVerdict(verdict string, elapsed time.Duration) {
	if m == nil {
		return
	}
	m.durationNanosSum.Add(elapsed.Nanoseconds())
	m.durationCount.Add(1)
	m.mu.Lock()
	m.verdicts[verdict]++
	m.mu.Unlock()
}

func (m *workerMetrics) handler() http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		var b strings.Builder

		b.WriteString("# HELP modern_oj_worker_claimed_total Total formal submissions claimed.\n")
		b.WriteString("# TYPE modern_oj_worker_claimed_total counter\n")
		fmt.Fprintf(&b, "modern_oj_worker_claimed_total %d\n", m.claimedTotal.Load())

		b.WriteString("# HELP modern_oj_worker_sample_runs_total Total sample runs processed.\n")
		b.WriteString("# TYPE modern_oj_worker_sample_runs_total counter\n")
		fmt.Fprintf(&b, "modern_oj_worker_sample_runs_total %d\n", m.sampleRunsTotal.Load())

		b.WriteString("# HELP modern_oj_worker_sandbox_errors_total Total transient sandbox errors.\n")
		b.WriteString("# TYPE modern_oj_worker_sandbox_errors_total counter\n")
		fmt.Fprintf(&b, "modern_oj_worker_sandbox_errors_total %d\n", m.sandboxErrorsTotal.Load())

		b.WriteString("# HELP modern_oj_worker_lease_lost_total Total submissions aborted due to lost lease.\n")
		b.WriteString("# TYPE modern_oj_worker_lease_lost_total counter\n")
		fmt.Fprintf(&b, "modern_oj_worker_lease_lost_total %d\n", m.leaseLostTotal.Load())

		b.WriteString("# HELP modern_oj_worker_judge_duration_seconds_sum Cumulative judging duration in seconds.\n")
		b.WriteString("# TYPE modern_oj_worker_judge_duration_seconds_sum counter\n")
		fmt.Fprintf(&b, "modern_oj_worker_judge_duration_seconds_sum %.6f\n", float64(m.durationNanosSum.Load())/1e9)
		b.WriteString("# HELP modern_oj_worker_judge_duration_seconds_count Total completed judging runs.\n")
		b.WriteString("# TYPE modern_oj_worker_judge_duration_seconds_count counter\n")
		fmt.Fprintf(&b, "modern_oj_worker_judge_duration_seconds_count %d\n", m.durationCount.Load())

		b.WriteString("# HELP modern_oj_worker_verdicts_total Total verdicts produced by type.\n")
		b.WriteString("# TYPE modern_oj_worker_verdicts_total counter\n")
		m.mu.Lock()
		for _, v := range []string{"AC", "WA", "TLE", "MLE", "RE", "OLE", "CE", "SE"} {
			fmt.Fprintf(&b, "modern_oj_worker_verdicts_total{verdict=%q} %d\n", v, m.verdicts[v])
		}
		m.mu.Unlock()

		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(b.String()))
	}
}
