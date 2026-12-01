package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"

	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

func writePDF(w http.ResponseWriter, r *http.Request, data []byte, name string, err error) {
	if err != nil {
		writeError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `inline; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

var unsafeFile = regexp.MustCompile(`[^A-Za-z0-9]+`)

// pdfName: "Suman Mali" → "Suman_Mali_CV.pdf".
func pdfName(name string) string {
	n := strings.Trim(unsafeFile.ReplaceAllString(name, "_"), "_")
	if n == "" {
		n = "CV"
	} else {
		n += "_CV"
	}
	return n + ".pdf"
}

// optionalResume decodes a CV from the body, or returns nil for an empty body.
func optionalResume(w http.ResponseWriter, r *http.Request) (*domain.Resume, error) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		return nil, &domain.ValidationError{Fields: map[string]string{"body": "too large"}}
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, nil
	}
	var cv domain.Resume
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&cv); err != nil {
		return nil, &domain.ValidationError{Fields: map[string]string{"body": "invalid JSON: " + err.Error()}}
	}
	return &cv, nil
}

func mountResume(mux *http.ServeMux, admin guarded, s *usecase.ResumeService) {
	// Public: the published CV as a PDF (the site's "Download CV").
	mux.HandleFunc("GET /api/v1/resume.pdf", func(w http.ResponseWriter, r *http.Request) {
		cv, err := s.Published(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		data, err := s.PDF(cv)
		writePDF(w, r, data, pdfName(cv.Name), err)
	})

	const base = "/api/v1/admin/resume"
	admin.HandleFunc("GET "+base, func(w http.ResponseWriter, r *http.Request) {
		st, err := s.State(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, st)
	})
	admin.HandleFunc("PUT "+base, func(w http.ResponseWriter, r *http.Request) {
		var cv domain.Resume
		if err := decode(w, r, &cv); err != nil {
			writeError(w, r, err)
			return
		}
		if _, err := s.SaveDraft(r.Context(), &cv); err != nil {
			writeError(w, r, err)
			return
		}
		st, err := s.State(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, st)
	})
	// Render a CV (the posted one, e.g. unsaved edits or a tailored CV; else the draft).
	admin.HandleFunc("POST "+base+"/pdf", func(w http.ResponseWriter, r *http.Request) {
		cv, err := optionalResume(w, r)
		if err != nil {
			writeError(w, r, err)
			return
		}
		if cv == nil {
			st, err := s.State(r.Context())
			if err != nil {
				writeError(w, r, err)
				return
			}
			cv = st.Draft
		}
		data, err := s.PDF(cv)
		writePDF(w, r, data, pdfName(cv.Name), err)
	})
	admin.HandleFunc("POST "+base+"/publish", func(w http.ResponseWriter, r *http.Request) {
		cv, rec, err := s.Publish(r.Context())
		if cv == nil && err != nil {
			writeError(w, r, err)
			return
		}
		// The CV is published even if the site rebuild could not be triggered: say so.
		writeJSON(w, http.StatusOK, map[string]any{"resume": cv, "publish": rec})
	})

	admin.HandleFunc("POST "+base+"/tailor", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			JobDescription string         `json:"jobDescription"`
			Title          string         `json:"title"`
			Resume         *domain.Resume `json:"resume"`
		}
		if err := decode(w, r, &body); err != nil {
			writeError(w, r, err)
			return
		}
		t, err := s.Tailor(r.Context(), body.Resume, body.Title, body.JobDescription)
		if errors.Is(err, usecase.ErrTailorDisabled) {
			writeJSON(w, http.StatusServiceUnavailable, apiError{Error: err.Error()})
			return
		}
		var ve *domain.ValidationError
		if err != nil && !errors.As(err, &ve) {
			// Model / network problems: show the reason instead of a bare 500.
			writeJSON(w, http.StatusBadGateway, apiError{Error: err.Error()})
			return
		}
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusCreated, t)
	})
	// AI: rough notes → finished bullet options.
	admin.HandleFunc("POST "+base+"/bullet", func(w http.ResponseWriter, r *http.Request) {
		var req usecase.BulletRequest
		if err := decode(w, r, &req); err != nil {
			writeError(w, r, err)
			return
		}
		out, err := s.WriteBullet(r.Context(), req)
		var ve *domain.ValidationError
		switch {
		case errors.Is(err, usecase.ErrTailorDisabled):
			writeJSON(w, http.StatusServiceUnavailable, apiError{Error: err.Error()})
		case errors.As(err, &ve):
			writeError(w, r, err)
		case err != nil:
			writeJSON(w, http.StatusBadGateway, apiError{Error: err.Error()})
		default:
			writeJSON(w, http.StatusOK, map[string]any{"bullets": out})
		}
	})
	// AI: a description (app summary, about text…) from notes and context.
	admin.HandleFunc("POST /api/v1/admin/ai/text", func(w http.ResponseWriter, r *http.Request) {
		var req usecase.TextRequest
		if err := decode(w, r, &req); err != nil {
			writeError(w, r, err)
			return
		}
		out, err := s.WriteText(r.Context(), req)
		var ve *domain.ValidationError
		switch {
		case errors.Is(err, usecase.ErrTailorDisabled):
			writeJSON(w, http.StatusServiceUnavailable, apiError{Error: err.Error()})
		case errors.As(err, &ve):
			writeError(w, r, err)
		case err != nil:
			writeJSON(w, http.StatusBadGateway, apiError{Error: err.Error()})
		default:
			writeJSON(w, http.StatusOK, map[string]any{"options": out})
		}
	})
	admin.HandleFunc("GET "+base+"/tailored", func(w http.ResponseWriter, r *http.Request) {
		items, err := s.TailoredList(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, items)
	})
	admin.HandleFunc("GET "+base+"/tailored/{id}", func(w http.ResponseWriter, r *http.Request) {
		t, err := s.TailoredGet(r.Context(), r.PathValue("id"))
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, t)
	})
	admin.HandleFunc("DELETE "+base+"/tailored/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := s.TailoredDelete(r.Context(), r.PathValue("id")); err != nil {
			writeError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
