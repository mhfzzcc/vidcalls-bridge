package main

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotImplemented = errors.New("adapter WhatsApp/media belum dihubungkan ke wa-vc-bot")
	ErrYouTubeBlocked = errors.New("yt-dlp gagal mengambil stream YouTube")
)

type SessionState string

const (
	StateNotPaired      SessionState = "NOT_PAIRED"
	StatePairingPending SessionState = "PAIRING_PENDING"
	StateLoggedOut      SessionState = "LOGGED_OUT"
	StateReconnecting   SessionState = "RECONNECTING"
	StateReady          SessionState = "READY"
)

type SessionSnapshot struct {
	State       SessionState
	Paired      bool
	Connected   bool
	JID         string
	PairingCode string
}

type SearchItem struct {
	Index    int    `json:"index"`
	Title    string `json:"title"`
	Channel  string `json:"channel"`
	Duration string `json:"duration"`
	URL      string `json:"url"`
}

type CallRequest struct {
	Target   string
	Query    string
	VideoURL string
	Title    string
	Notify   string
}

type CallResult struct {
	CallID     int    `json:"call_id"`
	Target     string `json:"target"`
	Label      string `json:"label"`
	Title      string `json:"title,omitempty"`
	Channel    string `json:"channel,omitempty"`
	Duration   string `json:"duration,omitempty"`
	WebpageURL string `json:"webpage_url,omitempty"`
}

type ActiveCallInfo struct {
	ID        int       `json:"id"`
	Target    string    `json:"target"`
	Label     string    `json:"label"`
	State     string    `json:"state"`
	StartedAt time.Time `json:"-"`
	UptimeSec int64     `json:"uptime_sec"`
}

// MediaAdapter adalah jembatan antara server HTTP multi-session dengan engine
// WhatsApp + YouTube milikmu (hypermeow + meowcaller + yt-dlp + ffmpeg).
type MediaAdapter interface {
	StartPair(ctx context.Context, sessionID, dbPath, phone string) (pairingCode string, err error)
	Snapshot(sessionID string) SessionSnapshot
	ActiveCall(sessionID string) *ActiveCallInfo
	StartCall(ctx context.Context, sessionID string, req CallRequest) (*CallResult, error)
	Hangup(sessionID string) (stopped bool, err error)
	Logout(ctx context.Context, sessionID string) error
	Search(ctx context.Context, query string) ([]SearchItem, error)
}

// StubAdapter dipakai agar server dapat di-compile langsung sebelum dihubungkan
// ke engine wa-vc-bot milikmu.
type StubAdapter struct{}

func NewStubAdapter() *StubAdapter {
	return &StubAdapter{}
}

func (a *StubAdapter) StartPair(_ context.Context, _, _, _ string) (string, error) {
	return "", ErrNotImplemented
}

func (a *StubAdapter) Snapshot(_ string) SessionSnapshot {
	return SessionSnapshot{State: StateNotPaired}
}

func (a *StubAdapter) ActiveCall(_ string) *ActiveCallInfo {
	return nil
}

func (a *StubAdapter) StartCall(_ context.Context, _ string, _ CallRequest) (*CallResult, error) {
	return nil, ErrNotImplemented
}

func (a *StubAdapter) Hangup(_ string) (bool, error) {
	return false, nil
}

func (a *StubAdapter) Logout(_ context.Context, _ string) error {
	return ErrNotImplemented
}

func (a *StubAdapter) Search(_ context.Context, _ string) ([]SearchItem, error) {
	return nil, ErrNotImplemented
}
