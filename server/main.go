package main

import (
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

func envInt(name string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(name))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

func loadAPIKeys() []string {
	seen := make(map[string]struct{})
	var keys []string
	add := func(k string) {
		k = strings.TrimSpace(k)
		if k == "" || strings.HasPrefix(k, "#") {
			return
		}
		if _, exists := seen[k]; exists {
			return
		}
		seen[k] = struct{}{}
		keys = append(keys, k)
	}

	add(os.Getenv("API_KEY"))
	for _, k := range strings.Split(os.Getenv("API_KEYS"), ",") {
		add(k)
	}
	if raw, err := os.ReadFile("api_keys.txt"); err == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			add(line)
		}
	}
	return keys
}

func main() {
	addr := strings.TrimSpace(os.Getenv("API_ADDR"))
	if addr == "" {
		if port := strings.TrimSpace(os.Getenv("SERVER_PORT")); port != "" {
			addr = "0.0.0.0:" + port
		} else {
			addr = "0.0.0.0:8787"
		}
	}

	sessionsDir := strings.TrimSpace(os.Getenv("SESSIONS_DIR"))
	if sessionsDir == "" {
		sessionsDir = "sessions"
	}

	cfg := ServerConfig{
		Addr:                   addr,
		SessionsDir:            sessionsDir,
		MaxActiveCalls:         envInt("MAX_ACTIVE_CALLS", 3),
		FreeCallsPerHour:       envInt("FREE_CALLS_PER_HOUR", 5),
		IPFallbackCallsPerHour: envInt("IP_FALLBACK_CALLS_PER_HOUR", 15),
		APIKeys:                loadAPIKeys(),
	}

	sessions, err := NewSessionManager(cfg.SessionsDir, cfg.MaxActiveCalls)
	if err != nil {
		log.Fatalf("[SERVER] gagal inisialisasi SessionManager: %v", err)
	}

	limiter := NewRateLimiter()

	// Ganti NewStubAdapter() dengan implementasi engine wa-vc-bot (hypermeow + meowcaller) kamu.
	adapter := NewStubAdapter()

	api := NewAPIServer(cfg, sessions, limiter, adapter)

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           api.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	log.Printf("[VIDCALLS-BRIDGE] aktif di http://%s (max_calls=%d, free=%d/jam, keys=%d)",
		cfg.Addr, cfg.MaxActiveCalls, cfg.FreeCallsPerHour, len(cfg.APIKeys))
	log.Fatal(srv.ListenAndServe())
}
