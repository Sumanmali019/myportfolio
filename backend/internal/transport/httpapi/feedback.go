package httpapi

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

// Each visitor (IP) may send this many notes per window.
const (
	feedbackPerWindow = 5
	feedbackWindow    = 10 * time.Minute
)

// feedbackLimiter counts recent submissions per IP (in memory, per instance).
type feedbackLimiter struct {
	mu   sync.Mutex
	hits map[string][]time.Time
	now  func() time.Time
}

// allow records a submission from ip and reports whether it is within the limit.
func (l *feedbackLimiter) allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	cutoff := now.Add(-feedbackWindow)
	// Forget old entries for every IP now and then, so the map can't grow without bound.
	if len(l.hits) > 10_000 {
		for k, ts := range l.hits {
			if len(ts) == 0 || !ts[len(ts)-1].After(cutoff) {
				delete(l.hits, k)
			}
		}
	}
	recent := l.hits[ip][:0]
	for _, t := range l.hits[ip] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= feedbackPerWindow {
		l.hits[ip] = recent
		return false
	}
	l.hits[ip] = append(recent, now)
	return true
}

// feedbackBody is what the site's form sends. Website is a honeypot: people never see it, bots
// fill it in.
type feedbackBody struct {
	Rating  int    `json:"rating"`
	Message string `json:"message"`
	Name    string `json:"name"`
	Email   string `json:"email"`
	Page    string `json:"page"`
	Website string `json:"website"`
}

// publicCORS lets any origin call a public endpoint (no cookies are involved).
func publicCORS(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Content-Type")
	h.Set("Access-Control-Max-Age", "86400")
}

// mountFeedback serves the site's feedback form (public) and its list in the admin.
func mountFeedback(mux *http.ServeMux, admin guarded, s *usecase.FeedbackService) {
	limiter := &feedbackLimiter{hits: map[string][]time.Time{}, now: time.Now}

	mux.HandleFunc("OPTIONS /api/v1/feedback", func(w http.ResponseWriter, _ *http.Request) {
		publicCORS(w)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /api/v1/feedback", func(w http.ResponseWriter, r *http.Request) {
		publicCORS(w)
		w.Header().Set("Cache-Control", "no-store")
		var body feedbackBody
		r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, apiError{Error: "invalid request"})
			return
		}
		// A bot filled the hidden field: say thanks and keep nothing.
		if body.Website != "" {
			writeJSON(w, http.StatusCreated, map[string]bool{"ok": true})
			return
		}
		if !limiter.allow(clientIP(r)) {
			writeJSON(w, http.StatusTooManyRequests, apiError{Error: "too many messages — try again in a few minutes"})
			return
		}
		_, err := s.Submit(r.Context(), &domain.Feedback{
			Rating: body.Rating, Message: body.Message, Name: body.Name, Email: body.Email, Page: body.Page,
		})
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusCreated, map[string]bool{"ok": true})
	})

	admin.HandleFunc("GET /api/v1/admin/feedback", func(w http.ResponseWriter, r *http.Request) {
		items, err := s.List(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, items)
	})
	admin.HandleFunc("DELETE /api/v1/admin/feedback/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := s.Delete(r.Context(), r.PathValue("id")); err != nil {
			writeError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
