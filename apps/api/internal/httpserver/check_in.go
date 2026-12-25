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
	// 初始经典名句（保持前 5 项顺序与 ID 不变）
	{ID: "qu-yuan-li-sao", Content: "路曼曼其修远兮，吾将上下而求索。", Source: "屈原"},
	{ID: "lu-you-instruction-to-son", Content: "纸上得来终觉浅，绝知此事要躬行。", Source: "陆游"},
	{ID: "xun-zi-encouraging-learning", Content: "不积跬步，无以至千里；不积小流，无以成江海。", Source: "荀子"},
	{ID: "liu-yuxi-waves-washing-sand", Content: "千淘万漉虽辛苦，吹尽狂沙始到金。", Source: "刘禹锡"},
	{ID: "confucius-analects", Content: "学而不思则罔，思而不学则殆。", Source: "孔子"},

	// 《崩坏：星穹铁道》
	{ID: "hsr-acheron-stars", Content: "愿此行，终抵群星。", Source: "黄泉《崩坏：星穹铁道》"},
	{ID: "hsr-firefly-ignite-sea", Content: "我将，点燃星海！", Source: "流萤《崩坏：星穹铁道》"},
	{ID: "hsr-castorice-bloom", Content: "冰消雪释时，花会盛开，你会找到我。", Source: "遐蝶《崩坏：星穹铁道》"},
	{ID: "hsr-cyrene-new-ending", Content: "为这个我们深爱的世界，写下不同以往的结局吧♪", Source: "昔涟《崩坏：星穹铁道》"},
	{ID: "hsr-cipher-outpace-fate", Content: "别怕摔，跑起来！命运就是只迟缓的若虫，它压根抓不住你！", Source: "赛飞儿《崩坏：星穹铁道》"},
	{ID: "hsr-anaxa-only-truth", Content: "可笑。这世界遍地虚假，唯有我才是真实。", Source: "那刻夏《崩坏：星穹铁道》"},

	// 《原神》
	{ID: "gi-mavuika-spark", Content: "无论何等渺小的火星，也终将被人注视。", Source: "玛薇卡《原神》"},
	{ID: "gi-citlali-not-shut-in", Content: "奶奶我那是看透世事的不修边幅，不是宅！", Source: "茜特菈莉《原神》"},
	{ID: "gi-skirk-stars-abyss", Content: "星海默然，覆灭无声。", Source: "丝柯克《原神》"},
	{ID: "gi-ineffa-upgrade", Content: "升级已完成，更可爱的伊涅芙竭诚为你服务。", Source: "伊涅芙《原神》"},

	// 《绝区零》
	{ID: "zzz-miyabi-order", Content: "秩序，不可破。秩序，不可破。", Source: "星见雅《绝区零》"},
	{ID: "zzz-astra-escape-plan", Content: "正式邀请你加入我的一日逃跑计划：翘班，逃跑，然后去热望角！", Source: "耀嘉音《绝区零》"},
	{ID: "zzz-yixuan-weather-talisman", Content: "你且将其拍下，换成手机桌布，最后点按天气预报，便可知晓阴晴云雨。另外，保持网络通畅。", Source: "仪玄《绝区零》"},

	// 《鸣潮》
	{ID: "ww-phoebe-cheer-up", Content: "岁主在上，今天也要打起精神来！", Source: "菲比《鸣潮》"},
	{ID: "ww-zani-overtime", Content: "加班……？那就加吧。", Source: "赞妮《鸣潮》"},
	{ID: "ww-brant-highlight", Content: "若是危险与逆境接踵而至，那便意味着——我们的高光时刻，就要来了！", Source: "布兰特《鸣潮》"},
	{ID: "ww-jinhsi-candle", Content: "世间晦暗，燃烛并非易事，而我偏想试一试，看我这小小的烛火能否点亮今州的天光！", Source: "今汐《鸣潮》"},

	// 《明日方舟：终末地》 / 《明日方舟》
	{ID: "endfield-chen-solve", Content: "过程并不重要，重要的是——问题被解决了。", Source: "陈千语《明日方舟：终末地》"},
	{ID: "arknights-logos-ritual", Content: "我想仪式还是正式点好些，过程虽繁琐——博士，您不会又想提前离开吧？", Source: "逻各斯《明日方舟》"},

	// 《蔚蓝档案》
	{ID: "ba-yuuka-calc", Content: "完美～与计算一致。", Source: "早濑优香《蔚蓝档案》"},
	{ID: "ba-aris-hero", Content: "所谓的勇者，只是身先众人……即使害怕仍勇于开创道路的角色而已。", Source: "天童爱丽丝《蔚蓝档案》"},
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
