// Package store is the persistence boundary for the API.
package store

import (
	"context"
	"errors"
	"io"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/internal/testset"
)

// ErrNotFound is returned when a requested row does not exist or is not visible.
var ErrNotFound = errors.New("store: not found")

var (
	ErrConflict              = errors.New("store: conflict")
	ErrUsernameTaken         = errors.New("store: username already taken")
	ErrEmailTaken            = errors.New("store: email already taken")
	ErrInvitationUnavailable = errors.New("store: invitation code unavailable")
	// ErrLastAdmin is returned when a change would leave no ACTIVE admin.
	ErrLastAdmin             = errors.New("store: operation would leave no active admin")
	ErrProblemCodeTaken      = errors.New("store: problem code already taken")
	ErrProblemSlugTaken      = errors.New("store: problem slug already taken")
	ErrTestSetNotReady       = errors.New("store: test set is not ready")
	ErrInvalidTestSet        = errors.New("store: invalid test set")
	ErrMissingActiveTestSet  = errors.New("store: active READY test set is required before publishing")
	ErrTagExists             = errors.New("store: tag already exists")
	ErrInFlightLimitExceeded = errors.New("store: in-flight submission limit exceeded")
	ErrDailyQuotaExceeded    = errors.New("store: daily submission quota exceeded")
)

type ProblemSummary struct {
	ID            int64
	Code          string
	Slug          string
	Title         string
	Difficulty    string
	Tags          []string
	TimeLimitMs   int32
	MemoryLimitMb int32
	SampleCount   int32
	UserStatus    string
}

type Sample struct {
	Input  string
	Output string
}

type ProblemDetail struct {
	ProblemSummary
	StatementMD string
	Samples     []Sample
}

type SubmissionTestResult struct {
	Ordinal  int32
	IsSample bool
	Verdict  string
	TimeMs   int32
	MemoryKb int32
}

type ListProblemsParams struct {
	Query            string
	Difficulty       string
	Tags             []string
	Page             int
	PageSize         int
	SessionTokenHash string
	UserID           uuid.UUID
}

type ListProblemsResult struct {
	Items            []ProblemSummary
	Total            int
	SolvedCount      int
	Tags             []string
	TagCounts        map[string]int
	DifficultyCounts map[string]int
}

type CreateSubmissionParams struct {
	ProblemID        int64
	Language         string
	JudgeMode        string
	SourceCode       string
	SessionTokenHash string
}

type Submission struct {
	ID              uuid.UUID
	Username        string
	ProblemID       int64
	ProblemCode     string
	ProblemSlug     string
	ProblemTitle    string
	Language        string
	SourceCode      string
	Status          string
	Verdict         *string
	JudgeMode       string
	PassedCount     *int32
	Score           *float64
	TotalCount      int32
	CurrentCase     int32
	TimeMs          *int32
	MemoryKb        *int32
	CompileLog      *string
	JudgeEnvVersion *string
	TestResults     []SubmissionTestResult
	CreatedAt       time.Time
	FinishedAt      *time.Time
}

type ListSubmissionsParams struct {
	SessionTokenHash string
	Username         string
	ProblemSlug      string
	ProblemQuery     string
	Verdict          string
	Language         string
	Page             int
	PageSize         int
}

type SubmissionListItem struct {
	ID           uuid.UUID
	Username     string
	ProblemID    int64
	ProblemCode  string
	ProblemSlug  string
	ProblemTitle string
	Language     string
	Status       string
	Verdict      *string
	JudgeMode    string
	PassedCount  *int32
	Score        *float64
	TotalCount   int32
	CurrentCase  int32
	TimeMs       *int32
	MemoryKb     *int32
	CreatedAt    time.Time
	FinishedAt   *time.Time
}

type ListSubmissionsResult struct {
	Items []SubmissionListItem
	Total int
}

type CreateSampleRunParams struct {
	ProblemID        int64
	Language         string
	SourceCode       string
	CustomInput      *string
	SessionTokenHash string
}

type SampleCaseResult struct {
	Ordinal        int32   `json:"ordinal"`
	Input          string  `json:"input"`
	ExpectedOutput *string `json:"expectedOutput"`
	ActualOutput   string  `json:"actualOutput"`
	Verdict        string  `json:"verdict"`
	TimeMs         int32   `json:"timeMs"`
	MemoryKb       int32   `json:"memoryKb"`
}

type SampleRun struct {
	ID         uuid.UUID
	ProblemID  int64
	Language   string
	Status     string
	Verdict    *string
	CompileLog *string
	Cases      []SampleCaseResult
	CreatedAt  time.Time
	FinishedAt *time.Time
}

type User struct {
	ID           uuid.UUID
	Username     string
	Email        *string
	DisplayName  string
	Bio          string
	AvatarID     int16
	PasswordHash string
	Status       string
	InviteCodeID *uuid.UUID
	IsLegacyAnon bool
	Roles        []string
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

// RegisterUserParams creates a user while atomically consuming an invitation.
type RegisterUserParams struct {
	InviteCode   string
	Username     string
	Email        *string
	DisplayName  string
	PasswordHash string
}

type UpdateUserProfileParams struct {
	ID          uuid.UUID
	DisplayName string
	Email       *string
	Bio         string
	AvatarID    *int16
	// PasswordHash, when set, is written in the same transaction and all other
	// sessions except KeepSessionID are revoked.
	PasswordHash  *string
	KeepSessionID *uuid.UUID
}

// AdminUpdateUserParams applies admin-side status/role changes atomically.
// Nil fields are left unchanged.
type AdminUpdateUserParams struct {
	ID     uuid.UUID
	Status *string
	Roles  *[]string
}

type Session struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	TokenHash string
	UserAgent string
	IPPrefix  string
	ExpiresAt time.Time
	RevokedAt *time.Time
	CreatedAt time.Time
}

type CreateSessionParams struct {
	UserID    uuid.UUID
	TokenHash string
	UserAgent string
	IPPrefix  string
	ExpiresAt time.Time
}

type InvitationCode struct {
	ID         uuid.UUID
	Code       string
	Note       string
	MaxUses    int32
	UsedCount  int32
	ExpiresAt  *time.Time
	DisabledAt *time.Time
	CreatedBy  *uuid.UUID
	CreatedAt  time.Time
}

type CreateInvitationParams struct {
	Code      string
	Note      string
	MaxUses   int32
	ExpiresAt *time.Time
	CreatedBy *uuid.UUID
}

type UpdateInvitationParams struct {
	ID         uuid.UUID
	Note       string
	MaxUses    int32
	ExpiresAt  *time.Time
	DisabledAt *time.Time
}

type CreateAuditLogParams struct {
	ActorUserID *uuid.UUID
	Action      string
	TargetType  string
	TargetID    string
	RequestID   string
	Metadata    map[string]any
}

type UserProfileStats struct {
	TotalSubmissions    int
	AcceptedSubmissions int
	SolvedProblems      int
	AttemptedProblems   int
	SolvedEasy          int
	SolvedMedium        int
	SolvedHard          int
}

type UserLanguageStat struct {
	Language string `json:"language"`
	Count    int    `json:"count"`
}

type UserHeatmapPoint struct {
	Date  string `json:"date"`
	Count int    `json:"count"`
}

type ListSubmissionsForUserParams struct {
	UserID       uuid.UUID
	Username     string
	ProblemSlug  string
	ProblemQuery string
	Verdict      string
	Language     string
	Page         int
	PageSize     int
}

type CreateSubmissionForUserParams struct {
	ProblemID   int64
	Language    string
	JudgeMode   string
	SourceCode  string
	UserID      uuid.UUID
	MaxInFlight int
	DailyQuota  int
}

type CreateSampleRunForUserParams struct {
	ProblemID   int64
	Language    string
	SourceCode  string
	CustomInput *string
	UserID      uuid.UUID
}

// Store is the API-facing persistence interface. Handlers depend on this
// interface so their tests do not need a live PostgreSQL instance.
type Store interface {
	GetPublishedStatement(ctx context.Context, slug string) (string, error)
	ListProblems(ctx context.Context, params ListProblemsParams) (ListProblemsResult, error)
	GetProblem(ctx context.Context, slug string) (ProblemDetail, error)
	GetProblemByID(ctx context.Context, id int64) (ProblemSummary, error)
	CreateSubmission(ctx context.Context, params CreateSubmissionParams) (Submission, error)
	GetSubmission(ctx context.Context, id uuid.UUID, sessionTokenHash string) (Submission, error)
	ListSubmissions(ctx context.Context, params ListSubmissionsParams) (ListSubmissionsResult, error)
	CreateSampleRun(ctx context.Context, params CreateSampleRunParams) (SampleRun, error)
	GetSampleRun(ctx context.Context, id uuid.UUID, sessionTokenHash string) (SampleRun, error)
	Ping(ctx context.Context) error

	GetUserByUsername(ctx context.Context, username string) (User, error)
	GetUserByID(ctx context.Context, id uuid.UUID) (User, error)
	GetUserByEmail(ctx context.Context, email string) (User, error)
	RegisterUser(ctx context.Context, params RegisterUserParams) (User, error)
	UpdateUserProfile(ctx context.Context, params UpdateUserProfileParams) (User, error)
	AdminUpdateUser(ctx context.Context, params AdminUpdateUserParams) (User, error)
	ListUsers(ctx context.Context, page, pageSize int) ([]User, int, error)

	CreateSession(ctx context.Context, params CreateSessionParams) (Session, error)
	GetSessionByTokenHash(ctx context.Context, tokenHash string) (Session, error)
	ExtendSession(ctx context.Context, id uuid.UUID, expiresAt time.Time) error
	RevokeSession(ctx context.Context, id uuid.UUID) error
	RevokeOtherSessions(ctx context.Context, userID, currentSessionID uuid.UUID) error

	GetInvitationByCode(ctx context.Context, code string) (InvitationCode, error)
	GetInvitationByID(ctx context.Context, id uuid.UUID) (InvitationCode, error)
	CreateInvitation(ctx context.Context, params CreateInvitationParams) (InvitationCode, error)
	UpdateInvitation(ctx context.Context, params UpdateInvitationParams) (InvitationCode, error)
	ListInvitations(ctx context.Context, page, pageSize int) ([]InvitationCode, int, error)

	CreateAuditLog(ctx context.Context, params CreateAuditLogParams) error

	GetUserProfileStats(ctx context.Context, userID uuid.UUID, judgeMode string) (UserProfileStats, error)
	ListUserLanguageStats(ctx context.Context, userID uuid.UUID) ([]UserLanguageStat, error)
	ListUserHeatmap(ctx context.Context, userID uuid.UUID) ([]UserHeatmapPoint, error)
	ListRecentSubmissionsForUser(ctx context.Context, userID uuid.UUID, limit int, judgeMode string) ([]SubmissionListItem, error)
	ListSubmissionsForUser(ctx context.Context, params ListSubmissionsForUserParams) (ListSubmissionsResult, error)
	ListAllSubmissions(ctx context.Context, params ListSubmissionsParams) (ListSubmissionsResult, error)
	GetSubmissionForUser(ctx context.Context, id, userID uuid.UUID) (Submission, error)
	GetSubmissionByID(ctx context.Context, id uuid.UUID) (Submission, error)
	GetSampleRunForUser(ctx context.Context, id, userID uuid.UUID) (SampleRun, error)
	CreateSubmissionForUser(ctx context.Context, params CreateSubmissionForUserParams) (Submission, error)
	CreateSampleRunForUser(ctx context.Context, params CreateSampleRunForUserParams) (SampleRun, error)

	ListAdminProblems(ctx context.Context, params ListAdminProblemsParams) (ListAdminProblemsResult, error)
	CreateAdminProblem(ctx context.Context, params CreateAdminProblemParams) (AdminProblemDetail, error)
	GetAdminProblem(ctx context.Context, id int64) (AdminProblemDetail, error)
	UpdateAdminProblem(ctx context.Context, params UpdateAdminProblemParams) (AdminProblemDetail, error)
	PublishAdminProblem(ctx context.Context, id int64, visibility string) (AdminProblemDetail, error)
	ArchiveAdminProblem(ctx context.Context, id int64) (AdminProblemDetail, error)
	UploadAdminProblemTestSetZIP(ctx context.Context, problemID int64, userID uuid.UUID, archive io.Reader, sampleOrdinals []int32, checker *TestSetCheckerOptions) (AdminTestSet, error)
	UploadAdminProblemTestSetCases(ctx context.Context, problemID int64, userID uuid.UUID, cases []testset.Case, checker *TestSetCheckerOptions) (AdminTestSet, error)
	ActivateAdminProblemTestSet(ctx context.Context, problemID int64, testSetID uuid.UUID, sampleOrdinals *[]int32, checker *TestSetCheckerOptions) (AdminProblemDetail, error)
	CreateSolutionVerification(ctx context.Context, params CreateSolutionVerificationParams) (SolutionVerification, error)
	GetSolutionVerification(ctx context.Context, problemID int64, verificationID uuid.UUID) (SolutionVerification, error)
	ListAdminTags(ctx context.Context) ([]AdminTag, error)
	CreateAdminTag(ctx context.Context, name string, createdBy uuid.UUID) (AdminTag, error)

	RejudgeSubmission(ctx context.Context, submissionID uuid.UUID) (RejudgeSubmissionResult, error)
	CancelSubmission(ctx context.Context, submissionID uuid.UUID) (CancelSubmissionResult, error)
	ListSubmissionAttempts(ctx context.Context, submissionID uuid.UUID) ([]JudgeAttempt, error)
	RejudgeProblem(ctx context.Context, problemID int64, actorID uuid.UUID) (RejudgeBatch, error)
	GetRejudgeBatch(ctx context.Context, batchID uuid.UUID) (RejudgeBatch, error)
	ListRejudgeBatches(ctx context.Context, page, pageSize int) (ListRejudgeBatchesResult, error)
	GetQueueOverviewDB(ctx context.Context) (QueueOverviewDB, error)
	GetDailyCheckIn(ctx context.Context, userID uuid.UUID, checkInDate string) (DailyCheckInStatus, error)
	CreateDailyCheckIn(ctx context.Context, params CreateDailyCheckInParams) (DailyCheckInStatus, error)
	// JudgeActivity returns site-wide judging throughput for the last windowHours hours.
	JudgeActivity(ctx context.Context, windowHours int) (JudgeActivityStats, error)
}

type ListAdminProblemsParams struct {
	Query      string
	Visibility string
	Page       int
	PageSize   int
}

type AdminProblemListItem struct {
	ID                      int64
	Code                    string
	Slug                    string
	Title                   string
	Difficulty              string
	Visibility              string
	Tags                    []string
	TimeLimitMs             int32
	MemoryLimitMb           int32
	ActiveVersionID         *uuid.UUID
	ActiveVersionNum        int32
	ActiveTestsetID         *uuid.UUID
	ActiveTestsetVersionNum int32
	ActiveTestsetCaseCount  int32
	CreatedAt               time.Time
}

type ListAdminProblemsResult struct {
	Items []AdminProblemListItem
	Total int
}

type AdminProblemVersion struct {
	ID            uuid.UUID
	VersionNum    int32
	StatementMD   string
	TimeLimitMs   int32
	MemoryLimitMb int32
	CreatedBy     uuid.UUID
	CreatedAt     time.Time
}

type AdminTestCaseManifest struct {
	Ordinal      int32
	IsSample     bool
	InputBytes   int64
	OutputBytes  int64
	InputSHA256  string
	OutputSHA256 string
}

type CheckerConfig struct {
	AbsEps float64 `json:"absEps"`
	RelEps float64 `json:"relEps"`
}

type TestSetCheckerOptions struct {
	CheckerType   string
	CheckerConfig *CheckerConfig
}

type AdminTestSet struct {
	ID                     uuid.UUID
	VersionNum             int32
	CaseCount              int32
	TotalUncompressedBytes int64
	ArchiveSHA256          string
	CheckerType            string
	CheckerConfig          CheckerConfig
	Status                 string
	CreatedBy              uuid.UUID
	CreatedAt              time.Time
	Manifests              []AdminTestCaseManifest
}

type AdminProblemDetail struct {
	ID              int64
	Code            string
	Slug            string
	Title           string
	Difficulty      string
	Visibility      string
	Tags            []string
	StatementMD     string
	TimeLimitMs     int32
	MemoryLimitMb   int32
	Published       bool
	ActiveVersionID *uuid.UUID
	ActiveTestsetID *uuid.UUID
	CreatedAt       time.Time
	Versions        []AdminProblemVersion
	TestSets        []AdminTestSet
	Samples         []Sample
}

type CreateAdminProblemParams struct {
	Code          string
	Slug          string
	Title         string
	Difficulty    string
	Tags          []string
	StatementMD   string
	TimeLimitMs   int32
	MemoryLimitMb int32
	CreatedBy     uuid.UUID
}

type UpdateAdminProblemParams struct {
	ID             int64
	Title          string
	Difficulty     string
	Tags           []string
	StatementMD    string
	TimeLimitMs    int32
	MemoryLimitMb  int32
	SampleOrdinals *[]int32
	UpdatedBy      uuid.UUID
}

type CreateSolutionVerificationParams struct {
	ProblemID   int64
	TestSetID   *uuid.UUID
	RequestedBy uuid.UUID
	Language    string
	SourceCode  string
}

type SolutionVerificationCase struct {
	Ordinal  int32  `json:"ordinal"`
	IsSample bool   `json:"isSample"`
	Verdict  string `json:"verdict"`
	TimeMs   int32  `json:"timeMs"`
	MemoryKb int32  `json:"memoryKb"`
}

type SolutionVerification struct {
	ID               uuid.UUID
	ProblemID        int64
	ProblemVersionID *uuid.UUID
	TestSetID        uuid.UUID
	Language         string
	Status           string
	Verdict          *string
	PassedCount      int32
	TotalCount       int32
	MaxTimeMs        *int32
	MaxMemoryKb      *int32
	CompileLog       *string
	JudgeEnvVersion  *string
	Cases            []SolutionVerificationCase
	CreatedAt        time.Time
	FinishedAt       *time.Time
}

type AdminTag struct {
	Name         string
	ProblemCount int
	CreatedAt    time.Time
}

type OutboxEvent struct {
	ID        int64
	Topic     string
	Payload   []byte
	CreatedAt time.Time
}

type RejudgeSubmissionResult struct {
	SubmissionID  uuid.UUID
	Status        string
	QueuePriority string
	AttemptSeq    int32
}

type CancelSubmissionResult struct {
	ID     uuid.UUID
	Status string
}

type JudgeAttempt struct {
	ID              uuid.UUID
	SubmissionID    uuid.UUID
	AttemptNo       int32
	TriggerReason   string
	RejudgeBatchID  *uuid.UUID
	TestSetID       *uuid.UUID
	WorkerID        string
	Verdict         *string
	PassedCount     int32
	TotalCount      int32
	TimeMs          *int32
	MemoryKb        *int32
	CompileLog      *string
	JudgeEnvVersion *string
	// CheckerType and CheckerConfig are the comparer snapshot taken when the attempt was claimed.
	CheckerType   string
	CheckerConfig CheckerConfig
	TestResults   []SubmissionTestResult
	StartedAt     time.Time
	FinishedAt    *time.Time
}

type RejudgeBatch struct {
	ID             uuid.UUID
	ProblemID      *int64
	ProblemCode    string
	ProblemTitle   string
	TestSetID      *uuid.UUID
	RequestedBy    uuid.UUID
	TotalCount     int32
	CompletedCount int32
	Status         string
	CreatedAt      time.Time
	FinishedAt     *time.Time
}

type ListRejudgeBatchesResult struct {
	Items []RejudgeBatch
	Total int
}

type QueueStatusCounts struct {
	Pending   int64 `json:"pending"`
	Compiling int64 `json:"compiling"`
	Running   int64 `json:"running"`
	Judging   int64 `json:"judging"`
	Finished  int64 `json:"finished"`
	Cancelled int64 `json:"cancelled"`
}

type QueuePriorityCounts struct {
	Contest  int64 `json:"contest"`
	Realtime int64 `json:"realtime"`
	Rejudge  int64 `json:"rejudge"`
}

type QueueOverviewDB struct {
	OutboxUnpublished int64
	ExpiredLeases     int64
	StatusCounts      QueueStatusCounts
	PriorityCounts    QueuePriorityCounts
}
