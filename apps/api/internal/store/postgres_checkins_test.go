package store_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func dailyCheckInParams(userID uuid.UUID, date, fortune string, quoteSeq int) store.CreateDailyCheckInParams {
	return store.CreateDailyCheckInParams{
		UserID:      userID,
		CheckInDate: date,
		CheckedAt:   time.Date(2026, 12, 24, 1, 2, 3, 0, time.UTC),
		Fortune:     fortune,
		Quote: store.CheckInQuote{
			ID:      fmt.Sprintf("quote-%d", quoteSeq),
			Content: fmt.Sprintf("语录 %d", quoteSeq),
			Source:  "测试作者",
		},
	}
}

func TestPostgresDailyCheckInConcurrencyStreakAndIsolation(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)
	userID := env.adminID
	fortunes := []string{"凶", "大凶", "吉", "大吉"}

	const concurrent = 8
	start := make(chan struct{})
	results := make(chan store.DailyCheckInStatus, concurrent)
	errs := make(chan error, concurrent)
	var wg sync.WaitGroup
	for i := range concurrent {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			status, err := env.apiStore.CreateDailyCheckIn(ctx, dailyCheckInParams(userID, "2026-12-24", fortunes[i%len(fortunes)], i))
			if err != nil {
				errs <- err
				return
			}
			results <- status
		}()
	}
	close(start)
	wg.Wait()
	close(results)
	close(errs)
	for err := range errs {
		t.Errorf("concurrent check-in: %v", err)
	}

	var winningFortune, winningQuote string
	count := 0
	for status := range results {
		count++
		if status.TotalDays != 1 || status.StreakDays != 1 || status.Today == nil {
			t.Errorf("concurrent status = %+v, want one total/streak day and today", status)
			continue
		}
		if winningFortune == "" {
			winningFortune = status.Today.Fortune
			winningQuote = status.Today.Quote.ID
		}
		if status.Today.Fortune != winningFortune || status.Today.Quote.ID != winningQuote {
			t.Errorf("concurrent responses disagree: fortune=%q quote=%q, want %q/%q", status.Today.Fortune, status.Today.Quote.ID, winningFortune, winningQuote)
		}
	}
	if count != concurrent {
		t.Fatalf("successful responses = %d, want %d", count, concurrent)
	}
	var rows int
	if err := env.pool.QueryRow(ctx, "SELECT count(*) FROM daily_check_ins WHERE user_id = $1 AND check_in_date = '2026-12-24'", userID).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 1 {
		t.Fatalf("stored rows = %d, want exactly one", rows)
	}

	second, err := env.apiStore.CreateDailyCheckIn(ctx, dailyCheckInParams(userID, "2026-12-25", "吉", 20))
	if err != nil {
		t.Fatal(err)
	}
	if second.TotalDays != 2 || second.StreakDays != 2 || second.Today == nil {
		t.Fatalf("second day = %+v, want total=2 streak=2", second)
	}
	nextUnchecked, err := env.apiStore.GetDailyCheckIn(ctx, userID, "2026-12-26")
	if err != nil {
		t.Fatal(err)
	}
	if nextUnchecked.TotalDays != 2 || nextUnchecked.StreakDays != 2 || nextUnchecked.Today != nil {
		t.Fatalf("next unchecked day = %+v, want yesterday's streak preserved", nextUnchecked)
	}
	broken, err := env.apiStore.GetDailyCheckIn(ctx, userID, "2026-12-27")
	if err != nil {
		t.Fatal(err)
	}
	if broken.StreakDays != 0 {
		t.Fatalf("broken streak = %d, want 0", broken.StreakDays)
	}
	restarted, err := env.apiStore.CreateDailyCheckIn(ctx, dailyCheckInParams(userID, "2026-12-27", "大吉", 21))
	if err != nil {
		t.Fatal(err)
	}
	if restarted.TotalDays != 3 || restarted.StreakDays != 1 {
		t.Fatalf("restarted streak = %+v, want total=3 streak=1", restarted)
	}

	otherID := uuid.New()
	if _, err := env.pool.Exec(ctx, "INSERT INTO users (id, username, display_name, password_hash, status) VALUES ($1, $2, $2, '', 'ACTIVE')", otherID, "checkin_"+otherID.String()[:8]); err != nil {
		t.Fatal(err)
	}
	other, err := env.apiStore.GetDailyCheckIn(ctx, otherID, "2026-12-27")
	if err != nil {
		t.Fatal(err)
	}
	if other.TotalDays != 0 || other.StreakDays != 0 || other.Today != nil {
		t.Fatalf("other user inherited records: %+v", other)
	}
	otherCreated, err := env.apiStore.CreateDailyCheckIn(ctx, dailyCheckInParams(otherID, "2026-12-27", "凶", 30))
	if err != nil {
		t.Fatal(err)
	}
	if otherCreated.TotalDays != 1 || otherCreated.StreakDays != 1 {
		t.Fatalf("other user first check-in = %+v", otherCreated)
	}
	unchanged, err := env.apiStore.GetDailyCheckIn(ctx, userID, "2026-12-27")
	if err != nil {
		t.Fatal(err)
	}
	if unchanged.TotalDays != 3 || unchanged.Today == nil || unchanged.Today.Fortune != "大吉" {
		t.Fatalf("first user's record changed after other user check-in: %+v", unchanged)
	}

	for i, tc := range []struct {
		dateStyle  string
		date       string
		wantTotal  int
		wantStreak int
	}{
		{dateStyle: "German", date: "2026-12-28", wantTotal: 4, wantStreak: 2},
		{dateStyle: "SQL,DMY", date: "2026-12-29", wantTotal: 5, wantStreak: 3},
		{dateStyle: "Postgres,MDY", date: "2026-12-30", wantTotal: 6, wantStreak: 4},
	} {
		t.Run("date_style_"+tc.dateStyle, func(t *testing.T) {
			parsed, err := url.Parse(env.pool.Config().ConnString())
			if err != nil {
				t.Fatal(err)
			}
			query := parsed.Query()
			query.Set("DateStyle", tc.dateStyle)
			parsed.RawQuery = query.Encode()
			scopedStore, err := store.NewPostgres(ctx, parsed.String())
			if err != nil {
				t.Fatalf("connect with DateStyle %q: %v", tc.dateStyle, err)
			}
			defer scopedStore.Close()

			created, err := scopedStore.CreateDailyCheckIn(ctx, dailyCheckInParams(userID, tc.date, "吉", 40+i))
			if err != nil {
				t.Fatalf("create with DateStyle %q: %v", tc.dateStyle, err)
			}
			if created.TotalDays != tc.wantTotal || created.StreakDays != tc.wantStreak || created.Today == nil || created.Today.CheckInDate != tc.date {
				t.Fatalf("create status with DateStyle %q = %+v, want total=%d streak=%d date=%s", tc.dateStyle, created, tc.wantTotal, tc.wantStreak, tc.date)
			}
			fetched, err := scopedStore.GetDailyCheckIn(ctx, userID, tc.date)
			if err != nil {
				t.Fatalf("get with DateStyle %q: %v", tc.dateStyle, err)
			}
			if fetched.TotalDays != tc.wantTotal || fetched.StreakDays != tc.wantStreak || fetched.Today == nil || fetched.Today.CheckInDate != tc.date {
				t.Fatalf("get status with DateStyle %q = %+v", tc.dateStyle, fetched)
			}
		})
	}
}

func TestPostgresDailyCheckInTimezoneReplay(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)
	first := dailyCheckInParams(env.adminID, "2026-12-23", "吉", 1)
	first.Location = time.UTC
	first.CheckedAt = time.Date(2026, 12, 23, 23, 30, 0, 0, time.UTC)
	if _, err := env.apiStore.CreateDailyCheckIn(ctx, first); err != nil {
		t.Fatal(err)
	}
	next := dailyCheckInParams(env.adminID, "2026-12-24", "大吉", 2)
	next.Location = time.FixedZone("UTC+8", 8*3600)
	if _, err := env.apiStore.CreateDailyCheckIn(ctx, next); !errors.Is(err, store.ErrAlreadyCheckedIn) {
		t.Fatalf("cross-zone duplicate = %v", err)
	}
	next.Location = time.UTC
	if _, err := env.apiStore.CreateDailyCheckIn(ctx, next); err != nil {
		t.Fatal(err)
	}
	next.Location = time.FixedZone("UTC+8", 8*3600)
	next.Fortune = "凶"
	got, err := env.apiStore.CreateDailyCheckIn(ctx, next)
	if err != nil || got.TotalDays != 2 || got.Today == nil || got.Today.Fortune != "大吉" {
		t.Fatalf("replay = %+v, err = %v", got, err)
	}
}
