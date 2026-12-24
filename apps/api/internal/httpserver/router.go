// Package httpserver wires the public REST API.
package httpserver

import (
	"log/slog"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/ratelimit"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/redisclient"
)

// Options configures the HTTP handler.
type Options struct {
	Objects                       objstore.Store
	Logger                        *slog.Logger
	Version                       string
	Store                         store.Store
	Redis                         *redisclient.Client
	Sessions                      *session.Manager
	CookieSecure                  bool
	SubmitIPLimit                 int
	SubmitSessionLimit            int
	SubmitMaxInFlight             int
	SubmitDailyQuota              int
	SubmitDailyQuotaProblemSetter int
	SubmitDailyQuotaAdmin         int
	SampleIPLimit                 int
	SampleSessionLimit            int
	AuthIPLimit                   int
	// Now overrides time.Now in tests (optional).
	Now func() time.Time
	// CheckInLimit defaults to 30 requests per user per minute; negative disables it in tests.
	CheckInLimit int
	// CheckInRandomIntn overrides the cryptographic random source in tests (optional).
	CheckInRandomIntn func(n int) (int, error)
	// SampleWaitTimeout caps synchronous waiting on POST /run-samples.
	// Zero defaults to 8s; negative disables waiting (used in fast unit tests).
	SampleWaitTimeout time.Duration
}

type Server struct {
	objects                       objstore.Store
	imageLimiter                  *ratelimit.Limiter
	imageSlots                    chan struct{}
	logger                        *slog.Logger
	version                       string
	store                         store.Store
	redis                         *redisclient.Client
	sessions                      *session.Manager
	authService                   *auth.Service
	cookieSecure                  bool
	ipLimiter                     *ratelimit.Limiter
	sessionLimiter                *ratelimit.Limiter
	submitMaxInFlight             int
	submitDailyQuota              int
	submitDailyQuotaProblemSetter int
	submitDailyQuotaAdmin         int
	sampleIPLimiter               *ratelimit.Limiter
	sampleSessionLimiter          *ratelimit.Limiter
	authIPLimiter                 *ratelimit.Limiter
	checkInLimiter                *ratelimit.Limiter
	sampleWaitTimeout             time.Duration
	now                           func() time.Time
	checkInRandomIntn             func(n int) (int, error)
	totalRequests                 atomic.Int64
	submissionsCreated            atomic.Int64
	sampleRunsCreated             atomic.Int64
	inFlightRejected              atomic.Int64
	dailyQuotaRejected            atomic.Int64
}

// New builds the API router. All public endpoints live under /api/v1.
func New(opts Options) http.Handler {
	return NewServer(opts).Handler()
}

// NewServer constructs the Server instance (allowing internal metrics inspection).
func NewServer(opts Options) *Server {
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}
	if opts.Sessions == nil {
		opts.Sessions = session.New(false)
	}
	waitTimeout := opts.SampleWaitTimeout
	if waitTimeout == 0 {
		waitTimeout = 8 * time.Second
	}

	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	checkInLimit := opts.CheckInLimit
	if checkInLimit == 0 {
		checkInLimit = 30
	}
	checkInRandomIntn := opts.CheckInRandomIntn
	if checkInRandomIntn == nil {
		checkInRandomIntn = secureRandomIntn
	}

	return &Server{
		objects:                       opts.Objects,
		imageLimiter:                  ratelimit.NewWithRedis("oj:rl:statement-image", 20, time.Minute, opts.Redis),
		imageSlots:                    make(chan struct{}, 2),
		logger:                        opts.Logger,
		version:                       opts.Version,
		store:                         opts.Store,
		redis:                         opts.Redis,
		sessions:                      opts.Sessions,
		authService:                   auth.NewService(opts.Store),
		cookieSecure:                  opts.CookieSecure,
		ipLimiter:                     ratelimit.NewWithRedis("oj:rl:submit:ip", opts.SubmitIPLimit, time.Minute, opts.Redis),
		sessionLimiter:                ratelimit.NewWithRedis("oj:rl:submit:sess", opts.SubmitSessionLimit, time.Minute, opts.Redis),
		submitMaxInFlight:             opts.SubmitMaxInFlight,
		submitDailyQuota:              opts.SubmitDailyQuota,
		submitDailyQuotaProblemSetter: opts.SubmitDailyQuotaProblemSetter,
		submitDailyQuotaAdmin:         opts.SubmitDailyQuotaAdmin,
		sampleIPLimiter:               ratelimit.NewWithRedis("oj:rl:sample:ip", opts.SampleIPLimit, time.Minute, opts.Redis),
		sampleSessionLimiter:          ratelimit.NewWithRedis("oj:rl:sample:sess", opts.SampleSessionLimit, time.Minute, opts.Redis),
		authIPLimiter:                 ratelimit.NewWithRedis("oj:rl:auth:ip", opts.AuthIPLimit, time.Minute, opts.Redis),
		checkInLimiter:                ratelimit.NewWithRedis("oj:rl:check-in", checkInLimit, time.Minute, opts.Redis),
		sampleWaitTimeout:             waitTimeout,
		now:                           nowFn,
		checkInRandomIntn:             checkInRandomIntn,
	}
}

func (s *Server) Handler() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(exposeRequestID)
	// Rate limiting keys must come from the direct peer. Forwarding headers are
	// only trustworthy behind an explicitly configured reverse-proxy boundary.
	r.Use(securityHeaders)
	r.Use(s.requestLogger())
	r.Use(middleware.Recoverer)

	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "resource not found")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
	})

	r.Route("/api/v1", func(r chi.Router) {
		// Public auth endpoints (CSRF-protected for browser requests; idempotent logout).
		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(15 * time.Second))
			r.Use(CSRFProtect)
			r.Post("/auth/register", s.handleRegister)
			r.Post("/auth/login", s.handleLogin)
			r.Post("/auth/logout", s.handleLogout)
		})

		// Health probes remain public.
		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(15 * time.Second))
			r.Get("/healthz", healthHandler(s.version))
			r.Get("/readyz", s.handleReady)
		})

		// SSE endpoint must not be wrapped by http.TimeoutHandler so http.Flusher works.
		r.With(s.RequireAuth).Get("/submissions/{id}/events", s.handleSubmissionEvents)

		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(15 * time.Second))
			r.Use(CSRFProtect)
			r.Use(s.RequireAuth)

			r.Get("/me", s.handleGetMe)
			r.Patch("/me", s.handleUpdateMe)
			r.Post("/me/sessions/revoke-others", s.handleRevokeOtherSessions)
			r.Get("/me/check-in", s.handleGetDailyCheckIn)
			r.Post("/me/check-in", s.handleCreateDailyCheckIn)
			r.Get("/users/{username}/profile", s.handleGetUserProfile)
			r.Get("/stats/judge-activity", s.handleGetJudgeActivity)

			r.Get("/statement-images/{name}", s.handleStatementImage)
			r.Get("/problems", s.handleListProblems)
			r.Get("/problems/{slug}", s.handleGetProblem)
			r.Post("/problems/{slug}/run-samples", s.handleCreateSampleRun)
			r.Get("/sample-runs/{id}", s.handleGetSampleRun)
			r.Get("/submissions", s.handleListSubmissions)
			r.Post("/submissions", s.handleCreateSubmission)
			r.Get("/submissions/{id}", s.handleGetSubmission)

			r.Route("/admin", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(s.RequireRole(auth.RoleAdmin))
					r.Get("/invitations", s.handleListInvitations)
					r.Post("/invitations", s.handleCreateInvitation)
					r.Patch("/invitations/{id}", s.handleUpdateInvitation)
					r.Get("/users", s.handleListUsers)
					r.Patch("/users/{id}", s.handleUpdateUser)
				})

				r.Group(func(r chi.Router) {
					r.Use(s.RequireRole(auth.RoleProblemSetter, auth.RoleAdmin))
					r.Get("/problems", s.handleListAdminProblems)
					r.Post("/statement-images", s.handleUploadStatementImage)
					r.Post("/problems", s.handleCreateAdminProblem)
					r.Get("/problems/{id}", s.handleGetAdminProblem)
					r.Put("/problems/{id}", s.handleUpdateAdminProblem)
					r.Post("/problems/{id}/publish", s.handlePublishAdminProblem)
					r.Post("/problems/{id}/archive", s.handleArchiveAdminProblem)
					r.Post("/problems/{id}/activate-testset", s.handleActivateAdminProblemTestSet)
					r.Post("/problems/{id}/verify-solution", s.handleVerifyAdminProblemSolution)
					r.Get("/problems/{id}/verifications/{verificationId}", s.handleGetAdminProblemVerification)
					r.Post("/problems/{id}/rejudge", s.handleRejudgeAdminProblem)
					r.Post("/submissions/{id}/rejudge", s.handleRejudgeAdminSubmission)
					r.Post("/submissions/{id}/cancel", s.handleCancelAdminSubmission)
					r.Get("/submissions/{id}/attempts", s.handleListAdminSubmissionAttempts)
					r.Get("/rejudge-batches", s.handleListAdminRejudgeBatches)
					r.Get("/rejudge-batches/{id}", s.handleGetAdminRejudgeBatch)
					r.Get("/system/queue-overview", s.handleGetAdminQueueOverview)
					r.Get("/tags", s.handleListAdminTags)
					r.Post("/tags", s.handleCreateAdminTag)
				})
			})
		})

		// ZIP testset upload can transfer up to 64 MiB and needs a longer timeout than 15s.
		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(60 * time.Second))
			r.Use(CSRFProtect)
			r.Use(s.RequireRole(auth.RoleProblemSetter, auth.RoleAdmin))
			r.Post("/admin/problems/{id}/testsets", s.handleUploadAdminProblemTestSet)
		})
	})

	return r
}

func (s *Server) internalError(w http.ResponseWriter, r *http.Request, message string, err error) {
	s.logger.Error(message, "error", err, "request_id", middleware.GetReqID(r.Context()))
	writeError(w, http.StatusInternalServerError, "internal_error", "internal server error")
}

func exposeRequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if reqID := middleware.GetReqID(r.Context()); reqID != "" {
			w.Header().Set("X-Request-ID", reqID)
		}
		next.ServeHTTP(w, r)
	})
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) requestLogger() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			s.totalRequests.Add(1)
			started := time.Now()
			wrapped := middleware.NewWrapResponseWriter(w, r.ProtoMajor)

			next.ServeHTTP(wrapped, r)

			s.logger.Info("http request",
				"request_id", middleware.GetReqID(r.Context()),
				"method", r.Method,
				"path", r.URL.Path,
				"status", wrapped.Status(),
				"bytes", wrapped.BytesWritten(),
				"duration_ms", time.Since(started).Milliseconds(),
				"remote_addr", r.RemoteAddr,
			)
		})
	}
}
