package httpserver

import (
	cryptorand "crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

const localCheckInDateLayout = "2006-01-02"

type checkInQuote struct {
	ID      string
	Content string
	Source  string
}

type checkInQuoteResponse struct {
	Content string `json:"content"`
	Source  string `json:"source"`
}

type checkInRecordResponse struct {
	Fortune string               `json:"fortune"`
	Quote   checkInQuoteResponse `json:"quote"`
}

type dailyCheckInResponse struct {
	CheckInDate string                 `json:"checkInDate"`
	TimeZone    string                 `json:"timeZone"`
	TotalDays   int                    `json:"totalDays"`
	StreakDays  int                    `json:"streakDays"`
	Today       *checkInRecordResponse `json:"today"`
}

type createDailyCheckInRequest struct {
	TimeZone string `json:"timeZone"`
}

// Ten equally likely slots encode the requested 0.1 / 0.2 / 0.4 / 0.3 weights exactly.
var checkInFortuneSlots = [...]string{"凶", "大凶", "大凶", "吉", "吉", "吉", "吉", "大吉", "大吉", "大吉"}

var checkInQuotes = []checkInQuote{
	{ID: "qu-yuan-li-sao", Content: "路曼曼其修远兮，吾将上下而求索。", Source: "屈原"},
	{ID: "lu-you-instruction-to-son", Content: "纸上得来终觉浅，绝知此事要躬行。", Source: "陆游"},
	{ID: "xun-zi-encouraging-learning", Content: "不积跬步，无以至千里；不积小流，无以成江海。", Source: "荀子"},
	{ID: "liu-yuxi-waves-washing-sand", Content: "千淘万漉虽辛苦，吹尽狂沙始到金。", Source: "刘禹锡"},
	{ID: "confucius-analects", Content: "学而不思则罔，思而不学则殆。", Source: "孔子"},
}

func checkInFortuneForRoll(roll int) (string, error) {
	if roll < 0 || roll >= len(checkInFortuneSlots) {
		return "", fmt.Errorf("fortune roll %d is out of range", roll)
	}
	return checkInFortuneSlots[roll], nil
}

func checkInQuoteForRoll(roll int) (checkInQuote, error) {
	if roll < 0 || roll >= len(checkInQuotes) {
		return checkInQuote{}, fmt.Errorf("quote roll %d is out of range", roll)
	}
	return checkInQuotes[roll], nil
}

func secureRandomIntn(n int) (int, error) {
	if n <= 0 {
		return 0, fmt.Errorf("random bound must be positive")
	}
	value, err := cryptorand.Int(cryptorand.Reader, big.NewInt(int64(n)))
	if err != nil {
		return 0, fmt.Errorf("draw random integer: %w", err)
	}
	return int(value.Int64()), nil
}

func resolveLocalCheckInDate(now time.Time, timeZone string) (string, string, *time.Location, error) {
	normalized := strings.TrimSpace(timeZone)
	if normalized == "" || normalized == "Local" || len(normalized) > 100 {
		return "", "", nil, fmt.Errorf("timeZone must be a non-empty IANA name of at most 100 bytes")
	}
	location, err := time.LoadLocation(normalized)
	if err != nil {
		return "", "", nil, fmt.Errorf("load time zone: %w", err)
	}
	return normalized, now.In(location).Format(localCheckInDateLayout), location, nil
}

func (s *Server) allowCheckInRequest(w http.ResponseWriter, userID uuid.UUID) bool {
	if !s.checkInLimiter.Enabled() {
		return true
	}
	allowed, retry := s.checkInLimiter.Allow(userID.String())
	if allowed {
		return true
	}
	seconds := int(retry/time.Second) + 1
	if seconds < 1 {
		seconds = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	writeError(w, http.StatusTooManyRequests, "rate_limited", "too many check-in requests, please retry later")
	return false
}

func writeDailyCheckInResponse(
	w http.ResponseWriter,
	timeZone string,
	checkInDate string,
	status store.DailyCheckInStatus,
) {
	response := dailyCheckInResponse{
		CheckInDate: checkInDate,
		TimeZone:    timeZone,
		TotalDays:   status.TotalDays,
		StreakDays:  status.StreakDays,
	}
	if status.Today != nil {
		response.Today = &checkInRecordResponse{
			Fortune: status.Today.Fortune,
			Quote: checkInQuoteResponse{
				Content: status.Today.Quote.Content,
				Source:  status.Today.Quote.Source,
			},
		}
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleGetDailyCheckIn(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	if !s.allowCheckInRequest(w, user.ID) {
		return
	}
	timeZone, checkInDate, _, err := resolveLocalCheckInDate(s.now(), r.URL.Query().Get("timeZone"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_time_zone", "timeZone must be a valid IANA time zone")
		return
	}
	status, err := s.store.GetDailyCheckIn(r.Context(), user.ID, checkInDate)
	if err != nil {
		s.internalError(w, r, "get daily check-in", err)
		return
	}
	writeDailyCheckInResponse(w, timeZone, checkInDate, status)
}

func (s *Server) handleCreateDailyCheckIn(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	if !s.allowCheckInRequest(w, user.ID) {
		return
	}
	var request createDailyCheckInRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	now := s.now()
	timeZone, checkInDate, location, err := resolveLocalCheckInDate(now, request.TimeZone)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_time_zone", "timeZone must be a valid IANA time zone")
		return
	}

	fortuneRoll, err := s.checkInRandomIntn(len(checkInFortuneSlots))
	if err != nil {
		s.internalError(w, r, "draw check-in fortune", err)
		return
	}
	fortune, err := checkInFortuneForRoll(fortuneRoll)
	if err != nil {
		s.internalError(w, r, "map check-in fortune", err)
		return
	}
	quoteRoll, err := s.checkInRandomIntn(len(checkInQuotes))
	if err != nil {
		s.internalError(w, r, "draw check-in quote", err)
		return
	}
	quote, err := checkInQuoteForRoll(quoteRoll)
	if err != nil {
		s.internalError(w, r, "map check-in quote", err)
		return
	}

	status, err := s.store.CreateDailyCheckIn(r.Context(), store.CreateDailyCheckInParams{
		UserID:      user.ID,
		CheckInDate: checkInDate,
		Location:    location,
		CheckedAt:   now.UTC(),
		Fortune:     fortune,
		Quote: store.CheckInQuote{
			ID:      quote.ID,
			Content: quote.Content,
			Source:  quote.Source,
		},
	})
	if err != nil {
		if errors.Is(err, store.ErrAlreadyCheckedIn) {
			writeError(w, http.StatusConflict, "already_checked_in", "already checked in for this local day")
			return
		}
		s.internalError(w, r, "create daily check-in", err)
		return
	}
	writeDailyCheckInResponse(w, timeZone, checkInDate, status)
}
