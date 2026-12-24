package store

import (
	"testing"
	"time"
)

func checkInRecordForTest(date string) DailyCheckInRecord {
	return DailyCheckInRecord{
		CheckInDate: date,
		CheckedAt:   time.Date(2026, 12, 24, 1, 0, 0, 0, time.UTC),
		Fortune:     "吉",
		Quote:       CheckInQuote{ID: "quote", Content: "内容", Source: "作者"},
	}
}

func TestSummarizeDailyCheckIns(t *testing.T) {
	consecutive := []DailyCheckInRecord{
		checkInRecordForTest("2026-12-22"),
		checkInRecordForTest("2026-12-21"),
		checkInRecordForTest("2026-12-20"),
	}
	tests := []struct {
		name       string
		records    []DailyCheckInRecord
		today      string
		wantTotal  int
		wantStreak int
		wantToday  bool
	}{
		{name: "checked today", records: consecutive, today: "2026-12-22", wantTotal: 3, wantStreak: 3, wantToday: true},
		{name: "yesterday keeps streak alive", records: consecutive, today: "2026-12-23", wantTotal: 3, wantStreak: 3},
		{name: "gap breaks streak", records: consecutive, today: "2026-12-24", wantTotal: 3, wantStreak: 0},
		{name: "gap before today restarts at one", records: []DailyCheckInRecord{checkInRecordForTest("2026-12-22"), checkInRecordForTest("2026-12-20")}, today: "2026-12-22", wantTotal: 2, wantStreak: 1, wantToday: true},
		{name: "future dates count but do not extend streak", records: append(consecutive, checkInRecordForTest("2026-12-23")), today: "2026-12-22", wantTotal: 4, wantStreak: 3, wantToday: true},
		{name: "empty", today: "2026-12-22", wantTotal: 0, wantStreak: 0},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := SummarizeDailyCheckIns(tt.records, tt.today)
			if err != nil {
				t.Fatalf("SummarizeDailyCheckIns: %v", err)
			}
			if got.TotalDays != tt.wantTotal || got.StreakDays != tt.wantStreak || (got.Today != nil) != tt.wantToday {
				t.Fatalf("status = %+v, want total=%d streak=%d today=%v", got, tt.wantTotal, tt.wantStreak, tt.wantToday)
			}
		})
	}
}

func TestSummarizeDailyCheckInsRejectsInvalidDates(t *testing.T) {
	if _, err := SummarizeDailyCheckIns(nil, "12/24/2026"); err == nil {
		t.Fatal("expected invalid current date to fail")
	}
	if _, err := SummarizeDailyCheckIns([]DailyCheckInRecord{checkInRecordForTest("invalid")}, "2026-12-24"); err == nil {
		t.Fatal("expected invalid stored date to fail")
	}
}

func TestCheckInConflictPreservesExactDate(t *testing.T) {
	zone := time.FixedZone("UTC+8", 8*3600)
	earlier := checkInRecordForTest("2026-12-23")
	earlier.CheckedAt = time.Date(2026, 12, 23, 23, 30, 0, 0, time.UTC)
	current := checkInRecordForTest("2026-12-24")
	if !HasCheckInOnLocalDate([]DailyCheckInRecord{earlier}, current.CheckInDate, zone) {
		t.Fatal("new date must not duplicate a check-in in the same local day")
	}
	for _, records := range [][]DailyCheckInRecord{{earlier, current}, {current, earlier}} {
		if HasCheckInOnLocalDate(records, current.CheckInDate, zone) {
			t.Fatal("existing date must remain idempotent regardless of row order")
		}
	}
}
