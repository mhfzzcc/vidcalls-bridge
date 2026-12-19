package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

var validSessionIDRe = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,48}$`)

type SessionMeta struct {
	ID        string `json:"id"`
	Token     string `json:"token"`
	LastPhone string `json:"last_phone,omitempty"`
}

type SessionManager struct {
	mu       sync.RWMutex
	baseDir  string
	metaPath string
	maxCalls int
	sessions map[string]*SessionMeta
}

func NewSessionManager(baseDir string, maxCalls int) (*SessionManager, error) {
	if err := os.MkdirAll(baseDir, 0o700); err != nil {
		return nil, err
	}
	if maxCalls <= 0 {
		maxCalls = 3
	}

	m := &SessionManager{
		baseDir:  baseDir,
		metaPath: filepath.Join(baseDir, "meta.json"),
		maxCalls: maxCalls,
		sessions: make(map[string]*SessionMeta),
	}

	if err := m.load(); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *SessionManager) load() error {
	raw, err := os.ReadFile(m.metaPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil
	}
	return json.Unmarshal(raw, &m.sessions)
}

func (m *SessionManager) saveLocked() error {
	raw, err := json.MarshalIndent(m.sessions, "", "  ")
	if err != nil {
		return err
	}
	tmpPath := m.metaPath + ".tmp"
	if err := os.WriteFile(tmpPath, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmpPath, m.metaPath)
}

func (m *SessionManager) MaxCalls() int {
	return m.maxCalls
}

func (m *SessionManager) DBPath(sessionID string) string {
	return filepath.Join(m.baseDir, sessionID+".db")
}

func (m *SessionManager) Get(sessionID string) (*SessionMeta, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	meta, ok := m.sessions[sessionID]
	if !ok {
		return nil, false
	}
	copyMeta := *meta
	return &copyMeta, true
}

func (m *SessionManager) VerifyToken(sessionID, token string) (exists bool, valid bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	meta, ok := m.sessions[sessionID]
	if !ok {
		return false, false
	}
	if subtle.ConstantTimeCompare([]byte(meta.Token), []byte(token)) == 1 {
		return true, true
	}
	return true, false
}

func (m *SessionManager) UpsertToken(sessionID, phone string) (token string, existed bool, err error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if meta, ok := m.sessions[sessionID]; ok {
		meta.LastPhone = phone
		if err := m.saveLocked(); err != nil {
			return "", true, err
		}
		return meta.Token, true, nil
	}

	tok, err := generateToken()
	if err != nil {
		return "", false, err
	}
	m.sessions[sessionID] = &SessionMeta{
		ID:        sessionID,
		Token:     tok,
		LastPhone: phone,
	}
	if err := m.saveLocked(); err != nil {
		delete(m.sessions, sessionID)
		return "", false, err
	}
	return tok, false, nil
}

func (m *SessionManager) Delete(sessionID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	delete(m.sessions, sessionID)
	if err := m.saveLocked(); err != nil {
		return err
	}
	if err := os.Remove(m.DBPath(sessionID)); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

func (m *SessionManager) CountActive(adapter MediaAdapter) int {
	m.mu.RLock()
	ids := make([]string, 0, len(m.sessions))
	for id := range m.sessions {
		ids = append(ids, id)
	}
	m.mu.RUnlock()

	count := 0
	for _, id := range ids {
		if adapter.ActiveCall(id) != nil {
			count++
		}
	}
	return count
}

func sanitizeSessionID(raw string) (string, bool) {
	id := strings.TrimSpace(raw)
	if id == "" {
		return "default", true
	}
	if !validSessionIDRe.MatchString(id) {
		return "", false
	}
	return id, true
}

func cleanDigits(raw string) string {
	var b strings.Builder
	for _, ch := range raw {
		if ch >= '0' && ch <= '9' {
			b.WriteRune(ch)
		}
	}
	return b.String()
}

func generateToken() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}
