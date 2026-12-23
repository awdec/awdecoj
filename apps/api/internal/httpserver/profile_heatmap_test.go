package httpserver

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

// profileFixtureStore wraps the in-memory store and injects deterministic
// heatmap / language stats data so the profile endpoint's JSON field names
// can be verified end-to-end.
type profileFixtureStore struct {
	*storetest.Memory
}

func (s *profileFixtureStore) ListUserHeatmap(context.Context, uuid.UUID) ([]store.UserHeatmapPoint, error) {
	return []store.UserHeatmapPoint{
		{Date: "2026-01-15", Count: 3},
		{Date: "2026-01-16", Count: 1},
	}, nil
}

func (s *profileFixtureStore) ListUserLanguageStats(context.Context, uuid.UUID) ([]store.UserLanguageStat, error) {
	return []store.UserLanguageStat{
		{Language: "cpp20", Count: 4},
	}, nil
}

func (s *profileFixtureStore) GetUserProfileStats(context.Context, uuid.UUID, string) (store.UserProfileStats, error) {
	return store.UserProfileStats{
		TotalSubmissions:    20,
		AcceptedSubmissions: 9,
		SolvedProblems:      6,
		AttemptedProblems:   8,
		SolvedEasy:          4,
		SolvedMedium:        2,
		SolvedHard:          0,
	}, nil
}

func TestUserProfileHeatmapJSONFieldNames(t *testing.T) {
	mem := storetest.NewMemory()
	password := "profile-test-pass-1"
	hash, err := auth.HashPassword(password)
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}
	user := mem.AddUser("heatmap_admin", hash, auth.StatusActive, auth.RoleAdmin)

	handler := New(Options{
		Logger:            slog.New(slog.NewTextHandler(io.Discard, nil)),
		Version:           "test",
		Store:             &profileFixtureStore{Memory: mem},
		Sessions:          session.New(false),
		AuthIPLimit:       0,
		SampleWaitTimeout: -1,
	})

	cookie := loginAndGetCookie(t, handler, user.Username, password)
	rec := doJSONRequest(t, handler, http.MethodGet,
		"/api/v1/users/"+user.Username+"/profile", nil, []*http.Cookie{cookie})
	if rec.Code != http.StatusOK {
		t.Fatalf("profile status = %d, body = %s", rec.Code, rec.Body.String())
	}

	body := rec.Body.String()

	// Heatmap points must use lowercase field names matching the API contract.
	if !strings.Contains(body, `"date":"2026-01-15"`) {
		t.Fatalf("profile response missing lowercase heatmap date, body = %s", body)
	}
	if !strings.Contains(body, `"count":3`) {
		t.Fatalf("profile response missing lowercase heatmap count, body = %s", body)
	}
	if strings.Contains(body, `"Date"`) || strings.Contains(body, `"Count"`) {
		t.Fatalf("profile response leaked Go field names (Date/Count), body = %s", body)
	}

	// Language stats must also use lowercase field names.
	if !strings.Contains(body, `"language":"cpp20"`) {
		t.Fatalf("profile response missing lowercase language, body = %s", body)
	}
	if strings.Contains(body, `"Language"`) {
		t.Fatalf("profile response leaked Go field name (Language), body = %s", body)
	}

	// Difficulty solved counts must be nested under stats.solvedByDifficulty.
	if !strings.Contains(body, `"solvedByDifficulty":{"easy":4,"medium":2,"hard":0}`) {
		t.Fatalf("profile response missing solvedByDifficulty breakdown, body = %s", body)
	}

	// Sanity: the response must be valid JSON with a parseable heatmap array.
	var parsed struct {
		Heatmap []struct {
			Date  string `json:"date"`
			Count int    `json:"count"`
		} `json:"heatmap"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("profile response is not valid JSON: %v", err)
	}
	if len(parsed.Heatmap) != 2 || parsed.Heatmap[0].Date != "2026-01-15" || parsed.Heatmap[0].Count != 3 {
		t.Fatalf("parsed heatmap = %+v, want [{2026-01-15 3} {2026-01-16 1}]", parsed.Heatmap)
	}
}
