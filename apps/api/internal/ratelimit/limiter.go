// Package ratelimit implements fixed-window rate limiters (in-memory and Redis-backed).
package ratelimit

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"github.com/awdec/modern-oj/internal/redisclient"
)

type entry struct {
	start time.Time
	count int
}

// Limiter enforces a fixed-window quota per key, optionally backed by shared Redis
// across multiple API instances with automatic local-memory fallback on transient errors.
type Limiter struct {
	mu          sync.Mutex
	prefix      string
	limit       int
	window      time.Duration
	now         func() time.Time
	redis       *redisclient.Client
	lastCleanup time.Time
	entries     map[string]entry
	rejected    atomic.Int64
}

func New(limit int, window time.Duration) *Limiter {
	return NewWithRedis("", limit, window, nil)
}

func NewWithRedis(prefix string, limit int, window time.Duration, redis *redisclient.Client) *Limiter {
	if limit <= 0 {
		limit = 0
	}
	return &Limiter{
		prefix:  prefix,
		limit:   limit,
		window:  window,
		now:     time.Now,
		redis:   redis,
		entries: make(map[string]entry),
	}
}

func (l *Limiter) Enabled() bool {
	return l != nil && l.limit > 0
}

func (l *Limiter) RejectedCount() int64 {
	if l == nil {
		return 0
	}
	return l.rejected.Load()
}

// Allow records an attempt for key. It returns false and the remaining wait
// when the key has exhausted its window.
func (l *Limiter) Allow(key string) (bool, time.Duration) {
	if !l.Enabled() {
		return true, 0
	}

	if l.redis != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
		allowed, retry, err := l.redis.FixedWindowAllow(ctx, l.prefix+":"+key, l.limit, l.window)
		cancel()
		if err == nil {
			if !allowed {
				l.rejected.Add(1)
			}
			return allowed, retry
		}
		// Fall through to in-memory limiter if Redis is transiently unreachable.
	}

	allowed, retry := l.allowLocal(key)
	if !allowed {
		l.rejected.Add(1)
	}
	return allowed, retry
}

func (l *Limiter) allowLocal(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	if l.lastCleanup.IsZero() {
		l.lastCleanup = now
	}
	if now.Sub(l.lastCleanup) >= l.window {
		for storedKey, storedEntry := range l.entries {
			if now.Sub(storedEntry.start) >= l.window {
				delete(l.entries, storedKey)
			}
		}
		l.lastCleanup = now
	}

	current, ok := l.entries[key]
	if !ok || now.Sub(current.start) >= l.window {
		l.entries[key] = entry{start: now, count: 1}
		return true, 0
	}

	if current.count >= l.limit {
		return false, current.start.Add(l.window).Sub(now)
	}

	current.count++
	l.entries[key] = current
	return true, 0
}
