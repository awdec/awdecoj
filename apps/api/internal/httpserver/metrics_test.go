package httpserver

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

type metricsFakeStore struct {
	*storetest.Memory
}

func (m *metricsFakeStore) CountByStatus(_ context.Context) (map[string]int64, error) {
	return map[string]int64{
		"PENDING":   2,
		"COMPILING": 1,
		"RUNNING":   0,
		"JUDGING":   0,
		"FINISHED":  10,
	}, nil
}

func TestMetricsHandlerExportsOutboxLeaseAndQueueGauges(t *testing.T) {
	st := &metricsFakeStore{Memory: storetest.NewMemory()}
	srv := NewServer(Options{
		Store:    st,
		Sessions: session.New(false),
	})

	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	rec := httptest.NewRecorder()
	srv.MetricsHandler()(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{
		`modern_oj_submissions_status_count{status="PENDING"} 2`,
		`modern_oj_submissions_status_count{status="JUDGING"} 0`,
		`modern_oj_outbox_unpublished_count `,
		`modern_oj_submissions_expired_leases_count `,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("metrics output missing %q:\n%s", want, body)
		}
	}
}

func TestAlertRulesReferenceExportedMetrics(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "infra", "monitoring", "alerts.yaml"))
	if err != nil {
		t.Fatalf("read alerts.yaml: %v", err)
	}
	text := string(data)
	for _, metric := range []string{
		"modern_oj_submissions_status_count",
		"modern_oj_submissions_expired_leases_count",
		"modern_oj_worker_lease_lost_total",
		"modern_oj_outbox_unpublished_count",
		"modern_oj_worker_verdicts_total",
		"modern_oj_worker_sandbox_errors_total",
	} {
		if !strings.Contains(text, metric) {
			t.Fatalf("alerts.yaml missing expected rule for metric %q", metric)
		}
	}
}
