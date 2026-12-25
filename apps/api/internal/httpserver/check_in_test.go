package httpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store/storetest"
)

func TestCheckInFortuneWeights(t *testing.T) {
	want := []string{"凶", "大凶", "大凶", "吉", "吉", "吉", "吉", "大吉", "大吉", "大吉"}
	for roll, expected := range want {
		got, err := checkInFortuneForRoll(roll)
		if err != nil {
			t.Fatalf("roll %d: %v", roll, err)
		}
		if got != expected {
			t.Errorf("roll %d = %q, want %q", roll, got, expected)
		}
	}
	for _, roll := range []int{-1, len(want)} {
		if _, err := checkInFortuneForRoll(roll); err == nil {
			t.Errorf("roll %d should be rejected", roll)
		}
	}
}

func TestCheckInQuoteLibraryHasCompleteUniqueEntries(t *testing.T) {
	if len(checkInQuotes) != 26 {
		t.Fatalf("quote count = %d, want 26", len(checkInQuotes))
	}
	seenIDs := map[string]struct{}{}
	seenContent := map[string]struct{}{}
	for i, quote := range checkInQuotes {
		if quote.ID == "" || quote.Content == "" || quote.Source == "" {
			t.Errorf("quote %d is incomplete: %+v", i, quote)
		}
		if utf8.RuneCountInString(quote.ID) > 60 {
			t.Errorf("quote %d ID exceeds 60 chars: %q", i, quote.ID)
		}
		if utf8.RuneCountInString(quote.Content) > 500 {
			t.Errorf("quote %d content exceeds 500 chars: %q", i, quote.Content)
		}
		if utf8.RuneCountInString(quote.Source) > 100 {
			t.Errorf("quote %d source exceeds 100 chars: %q", i, quote.Source)
		}
		if _, exists := seenIDs[quote.ID]; exists {
			t.Errorf("duplicate quote ID %q", quote.ID)
		}
		if _, exists := seenContent[quote.Content]; exists {
			t.Errorf("duplicate quote content %q", quote.Content)
		}
		seenIDs[quote.ID] = struct{}{}
		seenContent[quote.Content] = struct{}{}
		got, err := checkInQuoteForRoll(i)
		if err != nil || got != quote {
			t.Errorf("quote roll %d = %+v, %v; want %+v", i, got, err, quote)
		}
	}
	for _, roll := range []int{-1, len(checkInQuotes)} {
		if _, err := checkInQuoteForRoll(roll); err == nil {
			t.Errorf("quote roll %d should be rejected", roll)
		}
	}
}

func TestResolveLocalCheckInDate(t *testing.T) {
	now := time.Date(2026, 12, 24, 16, 30, 0, 0, time.UTC)
	t.Run("browser timezone", func(t *testing.T) {
		zone, date, loc, err := resolveLocalCheckInDate(now, "Asia/Shanghai")
		if err != nil {
			t.Fatalf("resolve Asia/Shanghai without relying on host zoneinfo: %v", err)
		}
		if zone != "Asia/Shanghai" || date != "2026-12-25" || loc == nil {
			t.Fatalf("resolved = %q, %q, %v; want Asia/Shanghai, 2026-12-25", zone, date, loc)
		}
	})
	for _, zone := range []string{"", "Local", "Mars/Olympus"} {
		t.Run("reject_"+zone, func(t *testing.T) {
			if _, _, _, err := resolveLocalCheckInDate(now, zone); err == nil {
				t.Fatalf("time zone %q should be rejected", zone)
			}
		})
	}
}

func TestDailyCheckInUsesBrowserTimeZoneAndPersistsResult(t *testing.T) {
	mem := storetest.NewMemory()
	user := mem.AddUser("checkin_user", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	now := time.Date(2026, 12, 24, 16, 30, 0, 0, time.UTC) // 2026-12-25 00:30 in Asia/Shanghai.
	rolls := []int{3, 2}
	rollCalls := 0
	randomIntn := func(n int) (int, error) {
		wantN := 10
		if rollCalls%2 == 1 {
			wantN = len(checkInQuotes)
		}
		if n != wantN {
			return 0, fmt.Errorf("random bound = %d, want %d", n, wantN)
		}
		if rollCalls >= len(rolls) {
			return 0, fmt.Errorf("unexpected random call %d", rollCalls)
		}
		value := rolls[rollCalls]
		rollCalls++
		return value, nil
	}
	handler := NewServer(Options{
		Store:             mem,
		Sessions:          session.New(false),
		Now:               func() time.Time { return now },
		CheckInRandomIntn: randomIntn,
		SampleWaitTimeout: -1,
	}).Handler()
	cookie := loginAndGetCookie(t, handler, user.Username, "password123")

	post := func() dailyCheckInResponse {
		t.Helper()
		rec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/me/check-in", map[string]string{"timeZone": "Asia/Shanghai"}, []*http.Cookie{cookie})
		if rec.Code != http.StatusOK {
			t.Fatalf("POST check-in = %d: %s", rec.Code, rec.Body.String())
		}
		var response dailyCheckInResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		return response
	}
	get := func() dailyCheckInResponse {
		t.Helper()
		rec := doJSONRequest(t, handler, http.MethodGet, "/api/v1/me/check-in?timeZone=Asia%2FShanghai", nil, []*http.Cookie{cookie})
		if rec.Code != http.StatusOK {
			t.Fatalf("GET check-in = %d: %s", rec.Code, rec.Body.String())
		}
		var response dailyCheckInResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		return response
	}

	first := post()
	if first.CheckInDate != "2026-12-25" || first.TimeZone != "Asia/Shanghai" || first.TotalDays != 1 || first.StreakDays != 1 || first.Today == nil {
		t.Fatalf("first response = %+v", first)
	}
	if first.Today.Fortune != "吉" || first.Today.Quote.Content != "不积跬步，无以至千里；不积小流，无以成江海。" || first.Today.Quote.Source != "荀子" {
		t.Fatalf("first draw = %+v", first.Today)
	}

	// A repeated request draws different candidates but must return the persisted original.
	rolls = []int{9, 4}
	rollCalls = 0
	repeated := post()
	if repeated.TotalDays != 1 || repeated.StreakDays != 1 || repeated.Today == nil || repeated.Today.Fortune != first.Today.Fortune || repeated.Today.Quote != first.Today.Quote {
		t.Fatalf("repeat changed the daily record: first=%+v repeated=%+v", first, repeated)
	}
	stored, err := mem.GetDailyCheckIn(context.Background(), user.ID, "2026-12-25")
	if err != nil {
		t.Fatal(err)
	}
	if stored.Today == nil || !stored.Today.CheckedAt.Equal(now) {
		t.Fatalf("stored check-in time = %+v, want %s", stored.Today, now)
	}

	// The next local day starts with yesterday's streak intact and no today record.
	now = now.Add(24 * time.Hour)
	next := get()
	if next.CheckInDate != "2026-12-26" || next.TotalDays != 1 || next.StreakDays != 1 || next.Today != nil {
		t.Fatalf("next unchecked response = %+v", next)
	}
	rolls = []int{0, 0}
	rollCalls = 0
	second := post()
	if second.TotalDays != 2 || second.StreakDays != 2 || second.Today == nil || second.Today.Fortune != "凶" || second.Today.Quote.Source != "屈原" {
		t.Fatalf("second day = %+v", second)
	}

	// Skip one full local day: the old streak is broken and a new check-in starts at one.
	now = now.Add(48 * time.Hour)
	broken := get()
	if broken.CheckInDate != "2026-12-28" || broken.TotalDays != 2 || broken.StreakDays != 0 || broken.Today != nil {
		t.Fatalf("broken response = %+v", broken)
	}
	rolls = []int{7, 4}
	rollCalls = 0
	restarted := post()
	if restarted.TotalDays != 3 || restarted.StreakDays != 1 || restarted.Today == nil || restarted.Today.Fortune != "大吉" || restarted.Today.Quote.Source != "孔子" {
		t.Fatalf("restarted response = %+v", restarted)
	}
}

func TestDailyCheckInRejectsInvalidTimeZoneWithoutWriting(t *testing.T) {
	mem := storetest.NewMemory()
	user := mem.AddUser("checkin_zone", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	handler := NewServer(Options{
		Store:    mem,
		Sessions: session.New(false),
		CheckInRandomIntn: func(int) (int, error) {
			t.Fatal("random draw must not run for an invalid time zone")
			return 0, nil
		},
		SampleWaitTimeout: -1,
	}).Handler()
	cookie := loginAndGetCookie(t, handler, user.Username, "password123")

	for _, target := range []string{
		"/api/v1/me/check-in",
		"/api/v1/me/check-in?timeZone=Local",
		"/api/v1/me/check-in?timeZone=Mars%2FOlympus",
	} {
		rec := doJSONRequest(t, handler, http.MethodGet, target, nil, []*http.Cookie{cookie})
		if rec.Code != http.StatusBadRequest {
			t.Errorf("GET %s = %d, want 400", target, rec.Code)
		}
	}
	rec := doJSONRequest(t, handler, http.MethodPost, "/api/v1/me/check-in", map[string]string{"timeZone": "Mars/Olympus"}, []*http.Cookie{cookie})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("POST invalid zone = %d, want 400: %s", rec.Code, rec.Body.String())
	}
	status, err := mem.GetDailyCheckIn(context.Background(), user.ID, "2026-12-24")
	if err != nil {
		t.Fatal(err)
	}
	if status.TotalDays != 0 || status.Today != nil {
		t.Fatalf("invalid requests wrote data: %+v", status)
	}
}

func TestDailyCheckInRateLimit(t *testing.T) {
	mem := storetest.NewMemory()
	user := mem.AddUser("checkin_limit", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	handler := NewServer(Options{Store: mem, Sessions: session.New(false), CheckInLimit: 1, SampleWaitTimeout: -1}).Handler()
	cookie := loginAndGetCookie(t, handler, user.Username, "password123")
	target := "/api/v1/me/check-in?timeZone=UTC"

	first := doJSONRequest(t, handler, http.MethodGet, target, nil, []*http.Cookie{cookie})
	if first.Code != http.StatusOK {
		t.Fatalf("first request = %d: %s", first.Code, first.Body.String())
	}
	second := doJSONRequest(t, handler, http.MethodGet, target, nil, []*http.Cookie{cookie})
	if second.Code != http.StatusTooManyRequests || second.Header().Get("Retry-After") == "" {
		t.Fatalf("limited request = %d, Retry-After=%q", second.Code, second.Header().Get("Retry-After"))
	}
}

func TestDecodeJSONBodyRejectsNonJSONAndTrailingJSONWithoutSideEffects(t *testing.T) {
	mem := storetest.NewMemory()
	user := mem.AddUser("json_guard", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	now := time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)
	handler := NewServer(Options{
		Store:             mem,
		Sessions:          session.New(false),
		Now:               func() time.Time { return now },
		SampleWaitTimeout: -1,
	}).Handler()
	cookie := loginAndGetCookie(t, handler, user.Username, "password123")

	for _, tc := range []struct {
		name        string
		contentType string
		body        string
		wantStatus  int
		wantCode    string
	}{
		{
			name:        "null_rejected",
			contentType: "application/json",
			body:        "null",
			wantStatus:  http.StatusBadRequest,
			wantCode:    "invalid_json",
		},
		{
			name:        "text_plain_rejected",
			contentType: "text/plain",
			body:        `{"timeZone":"Asia/Shanghai"}`,
			wantStatus:  http.StatusUnsupportedMediaType,
			wantCode:    "unsupported_media_type",
		},
		{
			name:        "trailing_object_rejected",
			contentType: "application/json",
			body:        `{"timeZone":"Asia/Shanghai"}{}`,
			wantStatus:  http.StatusBadRequest,
			wantCode:    "invalid_json",
		},
		{
			name:        "trailing_number_rejected",
			contentType: "application/json",
			body:        `{"timeZone":"Asia/Shanghai"} 123`,
			wantStatus:  http.StatusBadRequest,
			wantCode:    "invalid_json",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/me/check-in", bytes.NewBufferString(tc.body))
			req.Header.Set("Content-Type", tc.contentType)
			req.AddCookie(cookie)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, tc.wantStatus, rec.Body.String())
			}
			var payload errorEnvelope
			if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
				t.Fatalf("expected single JSON error object, got error %v for body %q", err, rec.Body.String())
			}
			if payload.Error.Code != tc.wantCode {
				t.Fatalf("error code = %q, want %q", payload.Error.Code, tc.wantCode)
			}
		})
	}

	status, err := mem.GetDailyCheckIn(context.Background(), user.ID, "2026-12-24")
	if err != nil {
		t.Fatal(err)
	}
	if status.TotalDays != 0 || status.Today != nil {
		t.Fatalf("rejected JSON requests mutated daily check-ins: %+v", status)
	}
}

func TestDailyCheckInBlocksTimezoneHoppingOnSameDay(t *testing.T) {
	mem := storetest.NewMemory()
	user := mem.AddUser("tz_hopper", mustHash(t, "password123"), auth.StatusActive, auth.RoleUser)
	now := time.Date(2026, 12, 24, 10, 30, 0, 0, time.UTC) // 2026-12-23 in Etc/GMT+12, 2026-12-25 in Pacific/Kiritimati.
	handler := NewServer(Options{
		Store:             mem,
		Sessions:          session.New(false),
		Now:               func() time.Time { return now },
		SampleWaitTimeout: -1,
	}).Handler()
	cookie := loginAndGetCookie(t, handler, user.Username, "password123")

	first := doJSONRequest(t, handler, http.MethodPost, "/api/v1/me/check-in", map[string]string{"timeZone": "Etc/GMT+12"}, []*http.Cookie{cookie})
	if first.Code != http.StatusOK {
		t.Fatalf("first check-in = %d: %s", first.Code, first.Body.String())
	}

	hop := doJSONRequest(t, handler, http.MethodPost, "/api/v1/me/check-in", map[string]string{"timeZone": "Pacific/Kiritimati"}, []*http.Cookie{cookie})
	if hop.Code != http.StatusConflict {
		t.Fatalf("timezone hop = %d, want 409; body=%s", hop.Code, hop.Body.String())
	}

	status, err := mem.GetDailyCheckIn(context.Background(), user.ID, "2026-12-25")
	if err != nil {
		t.Fatal(err)
	}
	if status.TotalDays != 1 {
		t.Fatalf("totalDays after timezone hop = %d, want 1", status.TotalDays)
	}
}
