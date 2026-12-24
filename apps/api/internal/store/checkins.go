package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

const checkInDateLayout = "2006-01-02"

// ErrAlreadyCheckedIn indicates the user already recorded a check-in on the same local calendar
// date when mapped into the requested time zone, preventing timezone-hopping inflation.
var ErrAlreadyCheckedIn = errors.New("already checked in for this local date")

// CheckInQuote is the immutable quote snapshot stored with a daily check-in.
type CheckInQuote struct {
	ID      string
	Content string
	Source  string
}

// DailyCheckInRecord is one user's check-in on one local calendar date.
type DailyCheckInRecord struct {
	CheckInDate string
	CheckedAt   time.Time
	Fortune     string
	Quote       CheckInQuote
}

// DailyCheckInStatus summarizes all-time participation and the streak ending today or yesterday.
type DailyCheckInStatus struct {
	TotalDays  int
	StreakDays int
	Today      *DailyCheckInRecord
}

// CreateDailyCheckInParams contains a candidate draw. An existing row for the same user and date
// wins unchanged, making repeated and concurrent requests idempotent.
type CreateDailyCheckInParams struct {
	UserID      uuid.UUID
	CheckInDate string
	Location    *time.Location
	CheckedAt   time.Time
	Fortune     string
	Quote       CheckInQuote
}

// HasCheckInOnLocalDate blocks a new date only. Replaying a stored date is
// idempotent even if another row also maps to that day in the requested zone.
func HasCheckInOnLocalDate(records []DailyCheckInRecord, checkInDate string, loc *time.Location) bool {
	if loc == nil {
		return false
	}
	conflict := false
	for _, record := range records {
		if record.CheckInDate == checkInDate {
			return false
		}
		if record.CheckedAt.In(loc).Format(checkInDateLayout) == checkInDate {
			conflict = true
		}
	}
	return conflict
}

// SummarizeDailyCheckIns computes total days and the current streak from immutable daily records.
// Future-dated rows count toward the total but cannot extend a streak for an earlier local date.
func SummarizeDailyCheckIns(records []DailyCheckInRecord, checkInDate string) (DailyCheckInStatus, error) {
	cursor, err := time.Parse(checkInDateLayout, checkInDate)
	if err != nil {
		return DailyCheckInStatus{}, fmt.Errorf("parse current check-in date: %w", err)
	}

	status := DailyCheckInStatus{TotalDays: len(records)}
	dates := make(map[string]struct{}, len(records))
	for _, record := range records {
		if _, err := time.Parse(checkInDateLayout, record.CheckInDate); err != nil {
			return DailyCheckInStatus{}, fmt.Errorf("parse stored check-in date %q: %w", record.CheckInDate, err)
		}
		if record.CheckInDate == checkInDate {
			recordCopy := record
			status.Today = &recordCopy
		}
		if record.CheckInDate <= checkInDate {
			dates[record.CheckInDate] = struct{}{}
		}
	}

	// A streak remains current through today when the latest check-in was yesterday.
	if _, ok := dates[checkInDate]; !ok {
		cursor = cursor.AddDate(0, 0, -1)
	}
	for {
		date := cursor.Format(checkInDateLayout)
		if _, ok := dates[date]; !ok {
			break
		}
		status.StreakDays++
		cursor = cursor.AddDate(0, 0, -1)
	}
	return status, nil
}

func dailyCheckInStatus(
	ctx context.Context,
	q *sqldb.Queries,
	userID uuid.UUID,
	checkInDate string,
) (DailyCheckInStatus, error) {
	rows, err := q.ListDailyCheckInsByUser(ctx, userID)
	if err != nil {
		return DailyCheckInStatus{}, fmt.Errorf("list daily check-ins: %w", err)
	}
	records := make([]DailyCheckInRecord, 0, len(rows))
	for _, row := range rows {
		records = append(records, DailyCheckInRecord{
			CheckInDate: row.CheckInDate,
			CheckedAt:   row.CheckedAt.Time.UTC(),
			Fortune:     row.Fortune,
			Quote: CheckInQuote{
				ID:      row.QuoteID,
				Content: row.QuoteContent,
				Source:  row.QuoteSource,
			},
		})
	}
	status, err := SummarizeDailyCheckIns(records, checkInDate)
	if err != nil {
		return DailyCheckInStatus{}, fmt.Errorf("summarize daily check-ins: %w", err)
	}
	return status, nil
}

// GetDailyCheckIn returns a user's status for the supplied browser-local date.
func (p *Postgres) GetDailyCheckIn(
	ctx context.Context,
	userID uuid.UUID,
	checkInDate string,
) (DailyCheckInStatus, error) {
	return dailyCheckInStatus(ctx, p.q, userID, checkInDate)
}

// CreateDailyCheckIn serializes candidates per user and preserves the first draw for each date.
func (p *Postgres) CreateDailyCheckIn(
	ctx context.Context,
	params CreateDailyCheckInParams,
) (DailyCheckInStatus, error) {
	if _, err := time.Parse(checkInDateLayout, params.CheckInDate); err != nil {
		return DailyCheckInStatus{}, fmt.Errorf("parse check-in date: %w", err)
	}
	var status DailyCheckInStatus
	err := p.inTx(ctx, func(q *sqldb.Queries) error {
		if err := q.LockDailyCheckInUser(ctx, params.UserID.String()); err != nil {
			return fmt.Errorf("lock daily check-in user: %w", err)
		}
		if params.Location != nil {
			rows, err := q.ListDailyCheckInsByUser(ctx, params.UserID)
			if err != nil {
				return fmt.Errorf("list daily check-ins: %w", err)
			}
			existing := make([]DailyCheckInRecord, 0, len(rows))
			for _, row := range rows {
				existing = append(existing, DailyCheckInRecord{
					CheckInDate: row.CheckInDate,
					CheckedAt:   row.CheckedAt.Time.UTC(),
				})
			}
			if HasCheckInOnLocalDate(existing, params.CheckInDate, params.Location) {
				return ErrAlreadyCheckedIn
			}
		}
		if _, err := q.InsertDailyCheckIn(ctx, sqldb.InsertDailyCheckInParams{
			UserID:       params.UserID,
			CheckInDate:  params.CheckInDate,
			CheckedAt:    pgtype.Timestamptz{Time: params.CheckedAt.UTC(), Valid: true},
			Fortune:      params.Fortune,
			QuoteID:      params.Quote.ID,
			QuoteContent: params.Quote.Content,
			QuoteSource:  params.Quote.Source,
		}); err != nil {
			return fmt.Errorf("insert daily check-in: %w", err)
		}
		var err error
		status, err = dailyCheckInStatus(ctx, q, params.UserID, params.CheckInDate)
		return err
	})
	if err != nil {
		return DailyCheckInStatus{}, err
	}
	return status, nil
}
