// Package ratelimit implements a small in-memory fixed-window limiter.
package ratelimit

import (
	"sync"
	"time"
)

type entry struct {
	start time.Time
	count int
}

type Limiter struct {
	mu      sync.Mutex
	limit   int
	window  time.Duration
	now     func() time.Time
	entries map[string]entry
}

func New(limit int, window time.Duration) *Limiter {
	if limit <= 0 {
		limit = 0
	}
	return &Limiter{
		limit:   limit,
		window:  window,
		now:     time.Now,
		entries: make(map[string]entry),
	}
}

func (l *Limiter) Enabled() bool {
	return l != nil && l.limit > 0
}

// Allow records an attempt for key. It returns false and the remaining wait
// when the key has exhausted its window.
func (l *Limiter) Allow(key string) (bool, time.Duration) {
	if !l.Enabled() {
		return true, 0
	}

	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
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
