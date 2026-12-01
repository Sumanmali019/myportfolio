package httpapi

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const sessionCookie = "admin_session"

// Authenticator signs the one admin in with an email and password, and keeps them signed in
// with an HMAC-signed, HttpOnly, SameSite=Strict cookie (no server-side session store, so it
// works across Cloud Run instances). Changing the password signs every session out.
type Authenticator struct {
	email string
	hash  []byte
	key   []byte
	ttl   time.Duration
	now   func() time.Time

	mu       sync.Mutex
	failures map[string][]time.Time
}

// AuthConfig configures the Authenticator.
type AuthConfig struct {
	Email string
	// PasswordHash is a bcrypt hash (cmd/passwd prints one).
	PasswordHash string
	// Secret signs sessions; keep it stable across restarts and instances.
	Secret string
	TTL    time.Duration
}

// Login attempts allowed per client address in failWindow.
const (
	maxFailures = 8
	failWindow  = 15 * time.Minute
)

// NewAuthenticator builds an Authenticator. Without a password hash nobody can sign in.
func NewAuthenticator(c AuthConfig) *Authenticator {
	if c.TTL <= 0 {
		c.TTL = 7 * 24 * time.Hour
	}
	mac := hmac.New(sha256.New, []byte(c.Secret))
	mac.Write([]byte(c.PasswordHash))
	return &Authenticator{
		email:    strings.ToLower(strings.TrimSpace(c.Email)),
		hash:     []byte(c.PasswordHash),
		key:      mac.Sum(nil),
		ttl:      c.TTL,
		now:      time.Now,
		failures: map[string][]time.Time{},
	}
}

// Configured reports whether sign-in is possible.
func (a *Authenticator) Configured() bool { return a.email != "" && len(a.hash) > 0 }

type session struct {
	Email   string `json:"e"`
	Expires int64  `json:"x"`
}

func (a *Authenticator) sign(s session) string {
	payload, _ := json.Marshal(s)
	p := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, a.key)
	mac.Write([]byte(p))
	return p + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (a *Authenticator) verify(token string) (session, bool) {
	p, sig, ok := strings.Cut(token, ".")
	if !ok {
		return session{}, false
	}
	mac := hmac.New(sha256.New, a.key)
	mac.Write([]byte(p))
	want := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if subtle.ConstantTimeCompare([]byte(sig), []byte(want)) != 1 {
		return session{}, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(p)
	if err != nil {
		return session{}, false
	}
	var s session
	if json.Unmarshal(raw, &s) != nil || s.Email != a.email || a.now().Unix() > s.Expires {
		return session{}, false
	}
	return s, true
}

// current returns the signed-in session, if any.
func (a *Authenticator) current(r *http.Request) (session, bool) {
	if !a.Configured() {
		return session{}, false
	}
	c, err := r.Cookie(sessionCookie)
	if err != nil {
		return session{}, false
	}
	return a.verify(c.Value)
}

// Middleware lets signed-in requests through and answers 401 otherwise.
func (a *Authenticator) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := a.current(r); !ok {
			writeJSON(w, http.StatusUnauthorized, apiError{Error: "sign in to continue"})
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func clientIP(r *http.Request) string {
	if f := r.Header.Get("X-Forwarded-For"); f != "" {
		return strings.TrimSpace(strings.Split(f, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// limited reports whether ip has failed too often recently (and forgets old failures).
func (a *Authenticator) limited(ip string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	cutoff := a.now().Add(-failWindow)
	recent := a.failures[ip][:0]
	for _, t := range a.failures[ip] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) == 0 {
		delete(a.failures, ip)
	} else {
		a.failures[ip] = recent
	}
	return len(recent) >= maxFailures
}

func (a *Authenticator) fail(ip string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.failures[ip] = append(a.failures[ip], a.now())
}

func secure(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (a *Authenticator) setCookie(w http.ResponseWriter, r *http.Request, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: secure(r), SameSite: http.SameSiteStrictMode,
	})
}

// mount registers /api/v1/auth/{login,logout,me}.
func (a *Authenticator) mount(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v1/auth/login", func(w http.ResponseWriter, r *http.Request) {
		if !a.Configured() {
			writeJSON(w, http.StatusServiceUnavailable, apiError{Error: "admin sign-in is not set up (ADMIN_EMAIL, ADMIN_PASSWORD_HASH)"})
			return
		}
		ip := clientIP(r)
		if a.limited(ip) {
			writeJSON(w, http.StatusTooManyRequests, apiError{Error: "too many attempts — try again in 15 minutes"})
			return
		}
		var body struct {
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		if err := decode(w, r, &body); err != nil {
			writeError(w, r, err)
			return
		}
		emailOK := subtle.ConstantTimeCompare([]byte(strings.ToLower(strings.TrimSpace(body.Email))), []byte(a.email)) == 1
		// Always compare the password, so a wrong email takes as long as a wrong password.
		passOK := bcrypt.CompareHashAndPassword(a.hash, []byte(body.Password)) == nil
		if !emailOK || !passOK {
			a.fail(ip)
			writeJSON(w, http.StatusUnauthorized, apiError{Error: "wrong email or password"})
			return
		}
		exp := a.now().Add(a.ttl)
		a.setCookie(w, r, a.sign(session{Email: a.email, Expires: exp.Unix()}), int(a.ttl.Seconds()))
		writeJSON(w, http.StatusOK, map[string]any{"email": a.email, "expires": exp.UTC()})
	})
	mux.HandleFunc("POST /api/v1/auth/logout", func(w http.ResponseWriter, r *http.Request) {
		a.setCookie(w, r, "", -1)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /api/v1/auth/me", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		s, ok := a.current(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, apiError{Error: "not signed in"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"email": s.Email, "expires": time.Unix(s.Expires, 0).UTC()})
	})
}
