package httpapi

import (
	"context"
	"io/fs"
	"net/http"
	"strings"

	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

// Services are the use cases the API exposes.
type Services struct {
	Profile    *usecase.ProfileService
	Companies  *usecase.Catalog[*domain.Company]
	Projects   *usecase.Catalog[*domain.Project]
	Apps       *usecase.Catalog[*domain.App]
	Animations *usecase.AnimationService
	Media      *usecase.MediaService
	Content    *usecase.ContentService
	Publish    *usecase.PublishService
	Resume     *usecase.ResumeService
	// Feedback: notes from the site's feedback form (optional).
	Feedback *usecase.FeedbackService
}

// Options configure the router.
type Options struct {
	// AdminUI is the embedded admin app, served at /.
	AdminUI fs.FS
	// MediaDir: local uploads served at /media/ (empty when files live in Firebase Storage).
	MediaDir string
	// SiteAssetsDir: the site's bundled images, served at /site-assets/ for previews (optional).
	SiteAssetsDir string
	// Ready reports whether dependencies (the database) answer.
	Ready func(ctx context.Context) error
	// CORSOrigins allowed to call the API from another origin.
	CORSOrigins []string
	// Auth signs the admin in. Nil: every admin route answers 401.
	Auth *Authenticator
}

// NewRouter wires every route.
func NewRouter(s Services, o Options) http.Handler {
	mux := http.NewServeMux()

	// Probes.
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if o.Ready != nil {
			if err := o.Ready(r.Context()); err != nil {
				writeJSON(w, http.StatusServiceUnavailable, apiError{Error: "not ready"})
				return
			}
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	})

	// Public: what the site builds from (scripts/content/pull.mjs).
	mux.HandleFunc("GET /api/v1/content", func(w http.ResponseWriter, r *http.Request) {
		b, err := s.Content.Bundle(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, b)
	})

	// Admin API: every route needs a signed-in session.
	auth := o.Auth
	if auth == nil {
		auth = NewAuthenticator(AuthConfig{})
	}
	auth.mount(mux)
	admin := guarded{mux: mux, wrap: auth.Middleware}
	if s.Resume != nil {
		mountResume(mux, admin, s.Resume)
	}
	if s.Feedback != nil {
		mountFeedback(mux, admin, s.Feedback)
	}
	admin.HandleFunc("GET /api/v1/admin/profile", func(w http.ResponseWriter, r *http.Request) {
		p, err := s.Profile.Get(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, p)
	})
	admin.HandleFunc("PUT /api/v1/admin/profile", func(w http.ResponseWriter, r *http.Request) {
		var p domain.Profile
		if err := decode(w, r, &p); err != nil {
			writeError(w, r, err)
			return
		}
		out, err := s.Profile.Update(r.Context(), &p)
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
	})
	mountCatalog(admin, "companies", s.Companies)
	mountCatalog(admin, "projects", s.Projects)
	mountCatalog(admin, "apps", s.Apps)
	mountCatalog(admin, "animations", s.Animations.Catalog)
	admin.HandleFunc("POST /api/v1/admin/animations/{id}/file", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, usecase.MaxUpload+1<<20)
		f, hdr, err := r.FormFile("file")
		if err != nil {
			writeError(w, r, &domain.ValidationError{Fields: map[string]string{"file": "choose a Lottie .json file"}})
			return
		}
		defer f.Close()
		a, err := s.Animations.UploadFile(r.Context(), r.PathValue("id"), hdr.Filename, f)
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, a)
	})
	admin.HandleFunc("DELETE /api/v1/admin/animations/{id}/file", func(w http.ResponseWriter, r *http.Request) {
		a, err := s.Animations.ResetFile(r.Context(), r.PathValue("id"))
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, a)
	})

	admin.HandleFunc("GET /api/v1/admin/media", func(w http.ResponseWriter, r *http.Request) {
		items, err := s.Media.List(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, items)
	})
	admin.HandleFunc("POST /api/v1/admin/media", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, usecase.MaxUpload+1<<20)
		f, hdr, err := r.FormFile("file")
		if err != nil {
			writeError(w, r, &domain.ValidationError{Fields: map[string]string{"file": "choose a file"}})
			return
		}
		defer f.Close()
		m, err := s.Media.Upload(r.Context(), r.FormValue("folder"), hdr.Filename, hdr.Header.Get("Content-Type"), f)
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusCreated, m)
	})
	admin.HandleFunc("DELETE /api/v1/admin/media/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := s.Media.Delete(r.Context(), r.PathValue("id")); err != nil {
			writeError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	admin.HandleFunc("POST /api/v1/admin/publish", func(w http.ResponseWriter, r *http.Request) {
		rec, err := s.Publish.Publish(r.Context())
		if err != nil && rec == nil {
			writeError(w, r, err)
			return
		}
		code := http.StatusAccepted
		if rec.Status == domain.PublishFailed {
			code = http.StatusBadGateway
		}
		writeJSON(w, code, rec)
	})
	admin.HandleFunc("GET /api/v1/admin/publish", func(w http.ResponseWriter, r *http.Request) {
		items, err := s.Publish.History(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, items)
	})

	if o.MediaDir != "" {
		files := http.StripPrefix("/media/", http.FileServer(http.Dir(o.MediaDir)))
		mux.Handle("GET /media/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			files.ServeHTTP(w, r)
		}))
	}
	if o.SiteAssetsDir != "" {
		mux.Handle("GET /site-assets/", http.StripPrefix("/site-assets/", http.FileServer(http.Dir(o.SiteAssetsDir))))
	}
	if o.AdminUI != nil {
		ui := http.FileServerFS(o.AdminUI)
		mux.Handle("GET /", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.Contains(r.URL.Path, ".") {
				w.Header().Set("Cache-Control", "no-cache")
			}
			ui.ServeHTTP(w, r)
		}))
	}

	return Chain(mux, Recover, RequestID, Logger, SecurityHeaders, CORS(o.CORSOrigins))
}

// guarded registers routes on mux with a middleware around each.
type guarded struct {
	mux  *http.ServeMux
	wrap Middleware
}

func (g guarded) HandleFunc(pattern string, h http.HandlerFunc) { g.mux.Handle(pattern, g.wrap(h)) }

// mountCatalog serves list/create/get/update/delete/reorder for one catalogue.
func mountCatalog[T domain.Entity](mux guarded, name string, c *usecase.Catalog[T]) {
	base := "/api/v1/admin/" + name
	mux.HandleFunc("GET "+base, func(w http.ResponseWriter, r *http.Request) {
		items, err := c.List(r.Context())
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, items)
	})
	mux.HandleFunc("POST "+base, func(w http.ResponseWriter, r *http.Request) {
		item := c.New()
		if err := decode(w, r, item); err != nil {
			writeError(w, r, err)
			return
		}
		out, err := c.Create(r.Context(), item)
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusCreated, out)
	})
	mux.HandleFunc("PUT "+base+"/order", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			IDs []string `json:"ids"`
		}
		if err := decode(w, r, &body); err != nil {
			writeError(w, r, err)
			return
		}
		items, err := c.Reorder(r.Context(), body.IDs)
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, items)
	})
	mux.HandleFunc("GET "+base+"/{id}", func(w http.ResponseWriter, r *http.Request) {
		item, err := c.Get(r.Context(), r.PathValue("id"))
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, item)
	})
	mux.HandleFunc("PUT "+base+"/{id}", func(w http.ResponseWriter, r *http.Request) {
		item := c.New()
		if err := decode(w, r, item); err != nil {
			writeError(w, r, err)
			return
		}
		out, err := c.Update(r.Context(), r.PathValue("id"), item)
		if err != nil {
			writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
	})
	mux.HandleFunc("DELETE "+base+"/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := c.Delete(r.Context(), r.PathValue("id")); err != nil {
			writeError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
