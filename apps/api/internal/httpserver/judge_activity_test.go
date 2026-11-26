package httpserver

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

// The home page draws one bar per hour, so the payload must always carry a full zero-filled window.
func TestJudgeActivityReturnsFullHourlyWindow(t *testing.T) {
	mem := storetest.NewMemory()
	mem.AddUser("student", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	handler := NewServer(Options{Store: mem, Sessions: session.New(false)}).Handler()
	cookie := loginAndGetCookie(t, handler, "student", "password123")

	rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/stats/judge-activity", nil, []*http.Cookie{cookie})
	if rec.Code != http.StatusOK {
		t.Fatalf("judge activity = %d: %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		WindowHours int `json:"windowHours"`
		Queued      int `json:"queued"`
		Buckets     []struct {
			Hour     time.Time `json:"hour"`
			Finished int64     `json:"finished"`
			Accepted int64     `json:"accepted"`
		} `json:"buckets"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if resp.WindowHours != judgeActivityWindowHours || len(resp.Buckets) != resp.WindowHours {
		t.Fatalf("window = %d buckets = %d, want %d zero-filled buckets", resp.WindowHours, len(resp.Buckets), judgeActivityWindowHours)
	}
	for i := 1; i < len(resp.Buckets); i++ {
		if gap := resp.Buckets[i].Hour.Sub(resp.Buckets[i-1].Hour); gap != time.Hour {
			t.Fatalf("bucket %d is %v after the previous one, want exactly 1h", i, gap)
		}
	}
}
