package ratelimit

import (
	"testing"
	"time"
)

func TestLimiterWindow(t *testing.T) {
	now := time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC)
	limiter := New(2, time.Minute)
	limiter.now = func() time.Time { return now }

	if allowed, _ := limiter.Allow("ip"); !allowed {
		t.Fatal("first attempt should be allowed")
	}
	if allowed, _ := limiter.Allow("ip"); !allowed {
		t.Fatal("second attempt should be allowed")
	}
	allowed, retry := limiter.Allow("ip")
	if allowed {
		t.Fatal("third attempt should be denied")
	}
	if retry <= 0 || retry > time.Minute {
		t.Fatalf("retry after = %s", retry)
	}

	now = now.Add(time.Minute)
	if allowed, _ := limiter.Allow("ip"); !allowed {
		t.Fatal("new window should allow again")
	}
}

func TestLimiterKeysAreIndependent(t *testing.T) {
	limiter := New(1, time.Minute)
	if allowed, _ := limiter.Allow("a"); !allowed {
		t.Fatal("a should be allowed")
	}
	if allowed, _ := limiter.Allow("b"); !allowed {
		t.Fatal("b should be allowed independently")
	}
	if allowed, _ := limiter.Allow("a"); allowed {
		t.Fatal("a should be limited")
	}
}

func TestDisabledLimiterAllowsEverything(t *testing.T) {
	limiter := New(0, time.Minute)
	for i := 0; i < 10; i++ {
		if allowed, _ := limiter.Allow("key"); !allowed {
			t.Fatal("disabled limiter must allow")
		}
	}
}

func TestLimiterRemovesExpiredEntries(t *testing.T) {
	now := time.Date(2026, 11, 25, 4, 0, 0, 0, time.UTC)
	limiter := New(1, time.Minute)
	limiter.now = func() time.Time { return now }

	if allowed, _ := limiter.Allow("expired"); !allowed {
		t.Fatal("first attempt should be allowed")
	}
	now = now.Add(2 * time.Minute)
	if allowed, _ := limiter.Allow("current"); !allowed {
		t.Fatal("new key should be allowed")
	}
	if _, ok := limiter.entries["expired"]; ok {
		t.Fatal("expired entry should be removed")
	}
	if _, ok := limiter.entries["current"]; !ok {
		t.Fatal("current entry should be retained")
	}
}
