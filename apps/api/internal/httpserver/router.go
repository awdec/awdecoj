// Package httpserver wires the public REST API.
package httpserver

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/awdec/modern-oj/apps/api/internal/ratelimit"
	"github.com/awdec/modern-oj/apps/api/internal/session"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

// Options configures the HTTP handler.
type Options struct {
	Logger             *slog.Logger
	Version            string
	Store              store.Store
	Sessions           *session.Manager
	SubmitIPLimit      int
	SubmitSessionLimit int
}

type Server struct {
	logger         *slog.Logger
	version        string
	store          store.Store
	sessions       *session.Manager
	ipLimiter      *ratelimit.Limiter
	sessionLimiter *ratelimit.Limiter
}

// New builds the API router. All public endpoints live under /api/v1.
func New(opts Options) http.Handler {
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}
	if opts.Sessions == nil {
		opts.Sessions = session.New(false)
	}

	server := &Server{
		logger:         opts.Logger,
		version:        opts.Version,
		store:          opts.Store,
		sessions:       opts.Sessions,
		ipLimiter:      ratelimit.New(opts.SubmitIPLimit, time.Minute),
		sessionLimiter: ratelimit.New(opts.SubmitSessionLimit, time.Minute),
	}

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(securityHeaders)
	r.Use(requestLogger(opts.Logger))
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(15 * time.Second))

	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "resource not found")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
	})

	r.Route("/api/v1", func(r chi.Router) {
		r.Get("/healthz", healthHandler(opts.Version))
		r.Get("/readyz", server.handleReady)
		r.Get("/problems", server.handleListProblems)
		r.Get("/problems/{slug}", server.handleGetProblem)
		r.Post("/submissions", server.handleCreateSubmission)
		r.Get("/submissions/{id}", server.handleGetSubmission)
	})

	return r
}

func (s *Server) internalError(w http.ResponseWriter, r *http.Request, message string, err error) {
	s.logger.Error(message, "error", err, "request_id", middleware.GetReqID(r.Context()))
	writeError(w, http.StatusInternalServerError, "internal_error", "internal server error")
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func requestLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			started := time.Now()
			wrapped := middleware.NewWrapResponseWriter(w, r.ProtoMajor)

			next.ServeHTTP(wrapped, r)

			logger.Info("http request",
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
