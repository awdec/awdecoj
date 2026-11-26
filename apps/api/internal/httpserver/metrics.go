package httpserver

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type statusCounterStore interface {
	CountByStatus(ctx context.Context) (map[string]int64, error)
}

// MetricsHandler returns an internal-only Prometheus text-format handler.
// It must only be mounted on an internal management listener, never on public /api/v1.
func (s *Server) MetricsHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var b strings.Builder

		b.WriteString("# HELP modern_oj_api_http_requests_total Total public API HTTP requests processed.\n")
		b.WriteString("# TYPE modern_oj_api_http_requests_total counter\n")
		fmt.Fprintf(&b, "modern_oj_api_http_requests_total %d\n", s.totalRequests.Load())

		b.WriteString("# HELP modern_oj_api_submissions_created_total Total formal submissions accepted.\n")
		b.WriteString("# TYPE modern_oj_api_submissions_created_total counter\n")
		fmt.Fprintf(&b, "modern_oj_api_submissions_created_total %d\n", s.submissionsCreated.Load())

		b.WriteString("# HELP modern_oj_api_sample_runs_created_total Total public sample runs accepted.\n")
		b.WriteString("# TYPE modern_oj_api_sample_runs_created_total counter\n")
		fmt.Fprintf(&b, "modern_oj_api_sample_runs_created_total %d\n", s.sampleRunsCreated.Load())

		b.WriteString("# HELP modern_oj_api_rate_limited_total Total requests rejected with HTTP 429.\n")
		b.WriteString("# TYPE modern_oj_api_rate_limited_total counter\n")
		fmt.Fprintf(&b, "modern_oj_api_rate_limited_total{scope=\"submit_ip\"} %d\n", s.ipLimiter.RejectedCount())
		fmt.Fprintf(&b, "modern_oj_api_rate_limited_total{scope=\"submit_session\"} %d\n", s.sessionLimiter.RejectedCount())
		fmt.Fprintf(&b, "modern_oj_api_rate_limited_total{scope=\"submit_in_flight\"} %d\n", s.inFlightRejected.Load())
		fmt.Fprintf(&b, "modern_oj_api_rate_limited_total{scope=\"submit_daily_quota\"} %d\n", s.dailyQuotaRejected.Load())
		fmt.Fprintf(&b, "modern_oj_api_rate_limited_total{scope=\"sample_ip\"} %d\n", s.sampleIPLimiter.RejectedCount())
		fmt.Fprintf(&b, "modern_oj_api_rate_limited_total{scope=\"sample_session\"} %d\n", s.sampleSessionLimiter.RejectedCount())

		if counter, ok := s.store.(statusCounterStore); ok && counter != nil {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			counts, err := counter.CountByStatus(ctx)
			cancel()
			if err == nil {
				b.WriteString("# HELP modern_oj_submissions_status_count Current submissions grouped by status.\n")
				b.WriteString("# TYPE modern_oj_submissions_status_count gauge\n")
				for _, st := range []string{"PENDING", "COMPILING", "RUNNING", "FINISHED"} {
					fmt.Fprintf(&b, "modern_oj_submissions_status_count{status=%q} %d\n", st, counts[st])
				}
			}
		}

		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(b.String()))
	}
}
