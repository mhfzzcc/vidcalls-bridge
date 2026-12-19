package main

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os/exec"
	"strings"
	"time"
)

type ServerConfig struct {
	Addr                   string
	SessionsDir            string
	MaxActiveCalls         int
	FreeCallsPerHour       int
	IPFallbackCallsPerHour int
	APIKeys                []string
}

type ServerSlotInfo struct {
	ActiveCalls int `json:"active_calls"`
	MaxCalls    int `json:"max_calls"`
}

type DepsInfo struct {
	FFmpeg bool `json:"ffmpeg"`
	YtDlp  bool `json:"yt_dlp"`
}

type QuotaInfo struct {
	Tier          string `json:"tier"`
	Unlimited     bool   `json:"unlimited"`
	Limit         int    `json:"limit,omitempty"`
	Remaining     int    `json:"remaining,omitempty"`
	Window        string `json:"window"`
	RetryAfterSec int    `json:"retry_after_sec,omitempty"`
}

type APIServer struct {
	cfg      ServerConfig
	sessions *SessionManager
	limiter  *RateLimiter
	adapter  MediaAdapter
}

func NewAPIServer(cfg ServerConfig, sessions *SessionManager, limiter *RateLimiter, adapter MediaAdapter) *APIServer {
	if cfg.FreeCallsPerHour <= 0 {
		cfg.FreeCallsPerHour = 5
	}
	if cfg.IPFallbackCallsPerHour <= 0 {
		cfg.IPFallbackCallsPerHour = 15
	}
	return &APIServer{
		cfg:      cfg,
		sessions: sessions,
		limiter:  limiter,
		adapter:  adapter,
	}
}

func (s *APIServer) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/api/session/status", s.handleStatus)
	mux.HandleFunc("/api/session/pair", s.handlePair)
	mux.HandleFunc("/api/session/logout", s.handleLogout)
	mux.HandleFunc("/api/search", s.handleSearch)
	mux.HandleFunc("/api/call", s.handleCall)
	mux.HandleFunc("/api/hangup", s.handleHangup)
	return mux
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		log.Printf("[API] gagal menulis response JSON: %v", err)
	}
}

func readJSONBody(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	err := json.NewDecoder(r.Body).Decode(dst)
	if err != nil && !errors.Is(err, io.EOF) {
		return err
	}
	return nil
}

func checkDeps() DepsInfo {
	_, ffErr := exec.LookPath("ffmpeg")
	_, ytErr := exec.LookPath("yt-dlp")
	return DepsInfo{
		FFmpeg: ffErr == nil,
		YtDlp:  ytErr == nil,
	}
}

func (s *APIServer) serverSlots() ServerSlotInfo {
	return ServerSlotInfo{
		ActiveCalls: s.sessions.CountActive(s.adapter),
		MaxCalls:    s.sessions.MaxCalls(),
	}
}

func (s *APIServer) checkAuth(r *http.Request) (hasValidKey bool, keyProvided bool) {
	key := strings.TrimSpace(r.Header.Get("X-API-Key"))
	if key == "" {
		return false, false
	}
	for _, validKey := range s.cfg.APIKeys {
		if subtle.ConstantTimeCompare([]byte(key), []byte(validKey)) == 1 {
			return true, true
		}
	}
	return false, true
}

func (s *APIServer) buildQuota(hasKey bool, jidKey string) QuotaInfo {
	if hasKey {
		return QuotaInfo{
			Tier:      "key",
			Unlimited: true,
			Window:    "1h",
		}
	}
	rem, waitSec := s.limiter.Peek("jid:"+jidKey, s.cfg.FreeCallsPerHour)
	return QuotaInfo{
		Tier:          "free",
		Unlimited:     false,
		Limit:         s.cfg.FreeCallsPerHour,
		Remaining:     rem,
		Window:        "1h",
		RetryAfterSec: waitSec,
	}
}

func (s *APIServer) requireMethod(w http.ResponseWriter, r *http.Request, method string) bool {
	if r.Method != method {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": fmt.Sprintf("Gunakan HTTP %s", method),
		})
		return false
	}
	return true
}

func (s *APIServer) requireValidKeyIfProvided(w http.ResponseWriter, r *http.Request) (hasKey bool, ok bool) {
	hasKey, provided := s.checkAuth(r)
	if provided && !hasKey {
		writeJSON(w, http.StatusUnauthorized, map[string]any{
			"ok":      false,
			"code":    "INVALID_KEY",
			"message": "API Key tidak valid",
		})
		return false, false
	}
	return hasKey, true
}

func (s *APIServer) handleHealth(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodGet) {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"server": s.serverSlots(),
		"deps":   checkDeps(),
	})
}

func (s *APIServer) handleStatus(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodGet) {
		return
	}
	hasKey, ok := s.requireValidKeyIfProvided(w, r)
	if !ok {
		return
	}

	rawSession := r.URL.Query().Get("session")
	if strings.TrimSpace(rawSession) == "" {
		rawSession = r.Header.Get("X-Session-Id")
	}
	sessionID, validID := sanitizeSessionID(rawSession)
	if !validID {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "sessionId hanya boleh huruf, angka, _ atau - (maks 48 karakter)",
		})
		return
	}

	exists, tokenValid := s.sessions.VerifyToken(sessionID, strings.TrimSpace(r.Header.Get("X-Session-Token")))
	if exists && !hasKey && !tokenValid {
		writeJSON(w, http.StatusForbidden, map[string]any{
			"ok":      false,
			"code":    "SESSION_FORBIDDEN",
			"message": "Session terkunci oleh token pemilik lain",
		})
		return
	}

	slots := s.serverSlots()
	deps := checkDeps()

	if !exists {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":          false,
			"code":        "NOT_PAIRED",
			"paired":      false,
			"connected":   false,
			"active_call": false,
			"server":      slots,
			"deps":        deps,
			"quota":       s.buildQuota(hasKey, sessionID),
			"message":     "WhatsApp belum ditautkan",
		})
		return
	}

	snap := s.adapter.Snapshot(sessionID)
	jidKey := sessionID
	if snap.JID != "" {
		jidKey = snap.JID
	}

	var callCopy *ActiveCallInfo
	if active := s.adapter.ActiveCall(sessionID); active != nil {
		c := *active
		if !c.StartedAt.IsZero() {
			c.UptimeSec = int64(time.Since(c.StartedAt).Seconds())
		}
		callCopy = &c
	}

	code := string(snap.State)
	if code == "" {
		code = string(StateNotPaired)
	}
	msg := statusMessage(snap.State)

	resp := map[string]any{
		"ok":          snap.State == StateReady && snap.Paired && snap.Connected,
		"code":        code,
		"paired":      snap.Paired,
		"connected":   snap.Connected,
		"jid":         snap.JID,
		"active_call": callCopy != nil,
		"server":      slots,
		"deps":        deps,
		"quota":       s.buildQuota(hasKey, jidKey),
		"message":     msg,
	}
	if snap.State == StatePairingPending && snap.PairingCode != "" {
		resp["pairing_code"] = snap.PairingCode
	}
	if callCopy != nil {
		resp["call"] = callCopy
	}

	writeJSON(w, http.StatusOK, resp)
}

func statusMessage(state SessionState) string {
	switch state {
	case StateReady:
		return "Terhubung dan siap digunakan"
	case StatePairingPending:
		return "Menunggu kode pairing dimasukkan di WhatsApp"
	case StateLoggedOut:
		return "Sesi WhatsApp telah logout / dicabut"
	case StateReconnecting:
		return "Sedang menyambung ulang ke WhatsApp"
	default:
		return "WhatsApp belum ditautkan"
	}
}

func (s *APIServer) handlePair(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodPost) {
		return
	}
	hasKey, ok := s.requireValidKeyIfProvided(w, r)
	if !ok {
		return
	}

	var body struct {
		Session string `json:"session"`
		Phone   string `json:"phone"`
	}
	if err := readJSONBody(w, r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Body JSON tidak valid",
		})
		return
	}
	if strings.TrimSpace(body.Session) == "" {
		body.Session = r.Header.Get("X-Session-Id")
	}

	sessionID, validID := sanitizeSessionID(body.Session)
	if !validID {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "sessionId tidak valid",
		})
		return
	}

	phone := cleanDigits(body.Phone)
	if len(phone) < 8 {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Nomor WA minimal 8 digit",
		})
		return
	}

	exists, tokenValid := s.sessions.VerifyToken(sessionID, strings.TrimSpace(r.Header.Get("X-Session-Token")))
	if exists && !hasKey && !tokenValid {
		writeJSON(w, http.StatusForbidden, map[string]any{
			"ok":      false,
			"code":    "SESSION_FORBIDDEN",
			"message": "Session terkunci oleh token pemilik lain",
		})
		return
	}

	token, existedBefore, err := s.sessions.UpsertToken(sessionID, phone)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": "Gagal menyimpan metadata sesi",
		})
		return
	}

	pairingCode, err := s.adapter.StartPair(r.Context(), sessionID, s.sessions.DBPath(sessionID), phone)
	if err != nil {
		if !existedBefore {
			_ = s.sessions.Delete(sessionID)
		}
		if errors.Is(err, ErrNotImplemented) {
			writeJSON(w, http.StatusNotImplemented, map[string]any{
				"ok":      false,
				"code":    "NOT_IMPLEMENTED",
				"message": err.Error(),
			})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": err.Error(),
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            true,
		"code":          "PAIRING_PENDING",
		"session":       sessionID,
		"session_token": token,
		"pairing_code":  pairingCode,
		"message":       "Masukkan kode pairing di WhatsApp > Perangkat Taut",
	})
}

func (s *APIServer) handleLogout(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodPost) {
		return
	}
	hasKey, ok := s.requireValidKeyIfProvided(w, r)
	if !ok {
		return
	}

	var body struct {
		Session string `json:"session"`
	}
	if err := readJSONBody(w, r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Body JSON tidak valid",
		})
		return
	}
	if strings.TrimSpace(body.Session) == "" {
		body.Session = r.Header.Get("X-Session-Id")
	}

	sessionID, validID := sanitizeSessionID(body.Session)
	if !validID {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "sessionId tidak valid",
		})
		return
	}

	exists, tokenValid := s.sessions.VerifyToken(sessionID, strings.TrimSpace(r.Header.Get("X-Session-Token")))
	if !exists {
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "NOT_PAIRED",
			"message": "WhatsApp belum ditautkan",
		})
		return
	}
	if !hasKey && !tokenValid {
		writeJSON(w, http.StatusForbidden, map[string]any{
			"ok":      false,
			"code":    "SESSION_FORBIDDEN",
			"message": "Session terkunci oleh token pemilik lain",
		})
		return
	}

	if err := s.adapter.Logout(r.Context(), sessionID); err != nil && !errors.Is(err, ErrNotImplemented) {
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": err.Error(),
		})
		return
	}

	if err := s.sessions.Delete(sessionID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": "Gagal menghapus data sesi",
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"code":    "LOGGED_OUT",
		"message": "Sesi berhasil dilepas",
	})
}

func (s *APIServer) handleSearch(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodGet) {
		return
	}
	if _, ok := s.requireValidKeyIfProvided(w, r); !ok {
		return
	}

	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Parameter q wajib diisi",
		})
		return
	}

	items, err := s.adapter.Search(r.Context(), q)
	if err != nil {
		if errors.Is(err, ErrYouTubeBlocked) {
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"ok":      false,
				"code":    "YT_BLOCKED",
				"message": "Gagal mengambil hasil dari YouTube",
			})
			return
		}
		if errors.Is(err, ErrNotImplemented) {
			writeJSON(w, http.StatusNotImplemented, map[string]any{
				"ok":      false,
				"code":    "NOT_IMPLEMENTED",
				"message": err.Error(),
			})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": err.Error(),
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"query": q,
		"items": items,
	})
}

func (s *APIServer) handleCall(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodPost) {
		return
	}
	hasKey, ok := s.requireValidKeyIfProvided(w, r)
	if !ok {
		return
	}

	var body struct {
		Session  string `json:"session"`
		Target   string `json:"target"`
		Query    string `json:"query"`
		VideoURL string `json:"video_url"`
		Title    string `json:"title"`
		Notify   string `json:"notify"`
	}
	if err := readJSONBody(w, r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Body JSON tidak valid",
		})
		return
	}
	if strings.TrimSpace(body.Session) == "" {
		body.Session = r.Header.Get("X-Session-Id")
	}

	sessionID, validID := sanitizeSessionID(body.Session)
	if !validID {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "sessionId tidak valid",
		})
		return
	}

	target := cleanDigits(body.Target)
	if len(target) < 8 {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Nomor target minimal 8 digit",
		})
		return
	}
	if strings.TrimSpace(body.Query) == "" && strings.TrimSpace(body.VideoURL) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "query atau video_url wajib diisi",
		})
		return
	}

	exists, tokenValid := s.sessions.VerifyToken(sessionID, strings.TrimSpace(r.Header.Get("X-Session-Token")))
	if !exists {
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "NOT_PAIRED",
			"message": "WhatsApp belum ditautkan",
		})
		return
	}
	if !hasKey && !tokenValid {
		writeJSON(w, http.StatusForbidden, map[string]any{
			"ok":      false,
			"code":    "SESSION_FORBIDDEN",
			"message": "Session terkunci oleh token pemilik lain",
		})
		return
	}

	snap := s.adapter.Snapshot(sessionID)
	switch snap.State {
	case StateLoggedOut:
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "LOGGED_OUT",
			"message": "Sesi WhatsApp telah logout / dicabut",
		})
		return
	case StatePairingPending:
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":           false,
			"code":         "PAIRING_PENDING",
			"pairing_code": snap.PairingCode,
			"message":      "Kode pairing masih menunggu di WhatsApp",
		})
		return
	case StateNotPaired:
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "NOT_PAIRED",
			"message": "WhatsApp belum ditautkan",
		})
		return
	}
	if !snap.Paired {
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "NOT_PAIRED",
			"message": "WhatsApp belum ditautkan",
		})
		return
	}
	if !snap.Connected {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"ok":      false,
			"code":    "RECONNECTING",
			"message": "Sedang menyambung ulang ke WhatsApp",
		})
		return
	}

	deps := checkDeps()
	if !deps.FFmpeg || !deps.YtDlp {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"ok":      false,
			"code":    "MISSING_DEPS",
			"deps":    deps,
			"message": "Komponen media ffmpeg/yt-dlp belum tersedia",
		})
		return
	}

	if active := s.adapter.ActiveCall(sessionID); active != nil {
		c := *active
		if !c.StartedAt.IsZero() {
			c.UptimeSec = int64(time.Since(c.StartedAt).Seconds())
		}
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "CALL_ACTIVE",
			"call":    c,
			"message": "Masih ada video call yang aktif",
		})
		return
	}

	slots := s.serverSlots()
	if slots.ActiveCalls >= slots.MaxCalls {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"ok":      false,
			"code":    "SERVER_BUSY",
			"server":  slots,
			"message": "Slot video call server penuh",
		})
		return
	}

	jidKey := sessionID
	if snap.JID != "" {
		jidKey = snap.JID
	}
	jidLimitKey := "jid:" + jidKey
	ipLimitKey := "ip:" + clientIP(r)

	quota := QuotaInfo{Tier: "key", Unlimited: true, Window: "1h"}
	if !hasKey {
		allowedJID, remJID, waitJID := s.limiter.Allow(jidLimitKey, s.cfg.FreeCallsPerHour)
		if !allowedJID {
			writeJSON(w, http.StatusTooManyRequests, map[string]any{
				"ok":   false,
				"code": "RATE_LIMITED",
				"quota": QuotaInfo{
					Tier:          "free",
					Unlimited:     false,
					Limit:         s.cfg.FreeCallsPerHour,
					Remaining:     0,
					Window:        "1h",
					RetryAfterSec: waitJID,
				},
				"message": fmt.Sprintf("Kuota gratis %dx call/jam habis", s.cfg.FreeCallsPerHour),
			})
			return
		}

		allowedIP, _, waitIP := s.limiter.Allow(ipLimitKey, s.cfg.IPFallbackCallsPerHour)
		if !allowedIP {
			s.limiter.Refund(jidLimitKey)
			writeJSON(w, http.StatusTooManyRequests, map[string]any{
				"ok":   false,
				"code": "RATE_LIMITED",
				"quota": QuotaInfo{
					Tier:          "free",
					Unlimited:     false,
					Limit:         s.cfg.IPFallbackCallsPerHour,
					Remaining:     0,
					Window:        "1h",
					RetryAfterSec: waitIP,
				},
				"message": "Batas panggilan gratis dari IP ini telah tercapai",
			})
			return
		}

		quota = QuotaInfo{
			Tier:      "free",
			Unlimited: false,
			Limit:     s.cfg.FreeCallsPerHour,
			Remaining: remJID,
			Window:    "1h",
		}
	}

	res, err := s.adapter.StartCall(r.Context(), sessionID, CallRequest{
		Target:   target,
		Query:    strings.TrimSpace(body.Query),
		VideoURL: strings.TrimSpace(body.VideoURL),
		Title:    strings.TrimSpace(body.Title),
		Notify:   cleanDigits(body.Notify),
	})
	if err != nil {
		if !hasKey {
			s.limiter.Refund(jidLimitKey)
			s.limiter.Refund(ipLimitKey)
		}
		if errors.Is(err, ErrYouTubeBlocked) {
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"ok":      false,
				"code":    "YT_BLOCKED",
				"message": "Gagal mengambil stream dari YouTube",
			})
			return
		}
		if errors.Is(err, ErrNotImplemented) {
			writeJSON(w, http.StatusNotImplemented, map[string]any{
				"ok":      false,
				"code":    "NOT_IMPLEMENTED",
				"message": err.Error(),
			})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": err.Error(),
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"code":        "CALL_STARTED",
		"call_id":     res.CallID,
		"target":      res.Target,
		"label":       res.Label,
		"title":       res.Title,
		"channel":     res.Channel,
		"duration":    res.Duration,
		"webpage_url": res.WebpageURL,
		"quota":       quota,
		"message":     "Video call dimulai",
	})
}

func (s *APIServer) handleHangup(w http.ResponseWriter, r *http.Request) {
	if !s.requireMethod(w, r, http.MethodPost) {
		return
	}
	hasKey, ok := s.requireValidKeyIfProvided(w, r)
	if !ok {
		return
	}

	var body struct {
		Session string `json:"session"`
	}
	if err := readJSONBody(w, r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "Body JSON tidak valid",
		})
		return
	}
	if strings.TrimSpace(body.Session) == "" {
		body.Session = r.Header.Get("X-Session-Id")
	}

	sessionID, validID := sanitizeSessionID(body.Session)
	if !validID {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "INVALID_REQUEST",
			"message": "sessionId tidak valid",
		})
		return
	}

	exists, tokenValid := s.sessions.VerifyToken(sessionID, strings.TrimSpace(r.Header.Get("X-Session-Token")))
	if !exists {
		writeJSON(w, http.StatusConflict, map[string]any{
			"ok":      false,
			"code":    "NOT_PAIRED",
			"message": "WhatsApp belum ditautkan",
		})
		return
	}
	if !hasKey && !tokenValid {
		writeJSON(w, http.StatusForbidden, map[string]any{
			"ok":      false,
			"code":    "SESSION_FORBIDDEN",
			"message": "Session terkunci oleh token pemilik lain",
		})
		return
	}

	stopped, err := s.adapter.Hangup(sessionID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"ok":      false,
			"code":    "INTERNAL_ERROR",
			"message": err.Error(),
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"stopped": stopped,
	})
}
