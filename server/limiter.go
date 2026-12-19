package main

import (
	"math"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const rateWindow = time.Hour

type RateLimiter struct {
	mu      sync.Mutex
	history map[string][]time.Time
}

func NewRateLimiter() *RateLimiter {
	return &RateLimiter{
		history: make(map[string][]time.Time),
	}
}

func (rl *RateLimiter) pruneLocked(key string, now time.Time) []time.Time {
	cutoff := now.Add(-rateWindow)
	entries := rl.history[key]
	kept := entries[:0]
	for _, t := range entries {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	if len(kept) == 0 {
		delete(rl.history, key)
		return nil
	}
	rl.history[key] = kept
	return kept
}

func (rl *RateLimiter) Peek(key string, limit int) (remaining int, retryAfterSec int) {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	kept := rl.pruneLocked(key, time.Now())
	if len(kept) >= limit {
		wait := time.Until(kept[0].Add(rateWindow))
		if wait < 0 {
			wait = 0
		}
		return 0, int(math.Ceil(wait.Seconds()))
	}
	return limit - len(kept), 0
}

func (rl *RateLimiter) Allow(key string, limit int) (allowed bool, remaining int, retryAfterSec int) {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	kept := rl.pruneLocked(key, now)
	if len(kept) >= limit {
		wait := time.Until(kept[0].Add(rateWindow))
		if wait < 0 {
			wait = 0
		}
		return false, 0, int(math.Ceil(wait.Seconds()))
	}
	kept = append(kept, now)
	rl.history[key] = kept
	return true, limit - len(kept), 0
}

func (rl *RateLimiter) Refund(key string) {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	entries := rl.history[key]
	if len(entries) > 0 {
		rl.history[key] = entries[:len(entries)-1]
		if len(rl.history[key]) == 0 {
			delete(rl.history, key)
		}
	}
}

func clientIP(r *http.Request) string {
	// Jika server berada di balik Cloudflare Tunnel, boleh aktifkan baris berikut:
	// if ip := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); ip != "" {
	// 	return ip
	// }
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil && host != "" {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}
