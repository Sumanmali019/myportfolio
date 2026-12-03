// Command api serves the portfolio admin: the REST API, the admin UI and the public content
// bundle the site builds from.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"cloud.google.com/go/firestore"
	gcs "cloud.google.com/go/storage"
	"github.com/google/uuid"

	"github.com/sumanm/portfolio-admin/internal/adapter/openai"
	"github.com/sumanm/portfolio-admin/internal/adapter/pdf"
	"github.com/sumanm/portfolio-admin/internal/adapter/publisher"
	fsrepo "github.com/sumanm/portfolio-admin/internal/adapter/repository/firestore"
	"github.com/sumanm/portfolio-admin/internal/adapter/repository/jsonfile"
	"github.com/sumanm/portfolio-admin/internal/adapter/storage"
	"github.com/sumanm/portfolio-admin/internal/config"
	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/seed"
	"github.com/sumanm/portfolio-admin/internal/transport/httpapi"
	"github.com/sumanm/portfolio-admin/internal/usecase"
	"github.com/sumanm/portfolio-admin/web"
)

func main() {
	if err := run(); err != nil {
		slog.Error("fatal", "err", err)
		os.Exit(1)
	}
}

// repos are the storage adapters chosen by config.
type repos struct {
	profile    usecase.Repository[*domain.Profile]
	companies  usecase.Repository[*domain.Company]
	projects   usecase.Repository[*domain.Project]
	apps       usecase.Repository[*domain.App]
	animations usecase.Repository[*domain.Animation]
	media      usecase.Repository[*domain.Media]
	publishes  usecase.Repository[*domain.Publish]
	resumes    usecase.Repository[*domain.Resume]
	tailored   usecase.Repository[*domain.TailoredResume]
	feedback   usecase.Repository[*domain.Feedback]
	ready      func(context.Context) error
	close      func() error
}

func openRepos(ctx context.Context, cfg config.Config) (*repos, error) {
	if cfg.Store == "firestore" {
		client, err := firestore.NewClient(ctx, cfg.ProjectID)
		if err != nil {
			return nil, fmt.Errorf("firestore: %w", err)
		}
		p := cfg.FirestorePrefix
		return &repos{
			profile:    fsrepo.NewCollection[*domain.Profile](client, p, "profile"),
			companies:  fsrepo.NewCollection[*domain.Company](client, p, "companies"),
			projects:   fsrepo.NewCollection[*domain.Project](client, p, "projects"),
			apps:       fsrepo.NewCollection[*domain.App](client, p, "apps"),
			animations: fsrepo.NewCollection[*domain.Animation](client, p, "animations"),
			media:      fsrepo.NewCollection[*domain.Media](client, p, "media"),
			publishes:  fsrepo.NewCollection[*domain.Publish](client, p, "publishes"),
			resumes:    fsrepo.NewCollection[*domain.Resume](client, p, "resume"),
			tailored:   fsrepo.NewCollection[*domain.TailoredResume](client, p, "tailored_resumes"),
			feedback:   fsrepo.NewCollection[*domain.Feedback](client, p, "feedback"),
			ready: func(ctx context.Context) error {
				_, err := client.Collection(p + "profile").Limit(1).Documents(ctx).GetAll()
				return err
			},
			close: client.Close,
		}, nil
	}
	s, err := jsonfile.Open(cfg.DataFile)
	if err != nil {
		return nil, err
	}
	return &repos{
		profile:    jsonfile.NewCollection[*domain.Profile](s, "profile"),
		companies:  jsonfile.NewCollection[*domain.Company](s, "companies"),
		projects:   jsonfile.NewCollection[*domain.Project](s, "projects"),
		apps:       jsonfile.NewCollection[*domain.App](s, "apps"),
		animations: jsonfile.NewCollection[*domain.Animation](s, "animations"),
		media:      jsonfile.NewCollection[*domain.Media](s, "media"),
		publishes:  jsonfile.NewCollection[*domain.Publish](s, "publishes"),
		resumes:    jsonfile.NewCollection[*domain.Resume](s, "resume"),
		tailored:   jsonfile.NewCollection[*domain.TailoredResume](s, "tailored_resumes"),
		feedback:   jsonfile.NewCollection[*domain.Feedback](s, "feedback"),
		ready:      func(context.Context) error { return nil },
		close:      func() error { return nil },
	}, nil
}

func openBlobs(ctx context.Context, cfg config.Config) (usecase.BlobStore, func() error, error) {
	if cfg.Blob == "firebase" {
		client, err := gcs.NewClient(ctx)
		if err != nil {
			return nil, nil, fmt.Errorf("storage: %w", err)
		}
		return &storage.Firebase{Client: client, Bucket: cfg.StorageBucket, Prefix: cfg.StoragePrefix}, client.Close, nil
	}
	return &storage.Local{Dir: cfg.MediaDir, BaseURL: cfg.PublicBaseURL}, func() error { return nil }, nil
}

// siteAssets returns dir when it exists (the admin runs next to the site), else "".
func siteAssets(dir string) string {
	if st, err := os.Stat(dir); err == nil && st.IsDir() {
		return dir
	}
	return ""
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	var handler slog.Handler = slog.NewTextHandler(os.Stdout, nil)
	if cfg.LogFormat == "json" {
		handler = slog.NewJSONHandler(os.Stdout, nil)
	}
	slog.SetDefault(slog.New(handler))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	r, err := openRepos(ctx, cfg)
	if err != nil {
		return err
	}
	defer r.close()
	blobs, closeBlobs, err := openBlobs(ctx, cfg)
	if err != nil {
		return err
	}
	defer closeBlobs()

	clock := func() time.Time { return time.Now().UTC() }
	ids := uuid.NewString
	media := usecase.NewMediaService(blobs, r.media, clock, ids)
	content := &usecase.ContentService{
		Profile:   usecase.NewProfileService(r.profile, clock),
		Companies: usecase.NewCatalog(r.companies, clock, func() *domain.Company { return &domain.Company{} }),
		Projects:  usecase.NewCatalog(r.projects, clock, func() *domain.Project { return &domain.Project{} }),
		Apps:      usecase.NewCatalog(r.apps, clock, func() *domain.App { return &domain.App{} }),
		Animations: usecase.NewAnimationService(
			usecase.NewCatalog(r.animations, clock, func() *domain.Animation { return &domain.Animation{} }),
			media,
		),
		Resumes: r.resumes,
	}
	publish := usecase.NewPublishService(content, publisher.NewWebhook(cfg.DeployHookURL), r.publishes, clock, ids)
	resume := usecase.NewResumeService(r.resumes, r.tailored, pdf.Renderer{}, openai.New(cfg.OpenAIKey, cfg.OpenAIModel), publish, clock, ids)
	if seeded, err := seed.FromFile(ctx, cfg.SeedFile, content); err != nil {
		return fmt.Errorf("seed: %w", err)
	} else if seeded {
		slog.Info("seeded the store", "from", cfg.SeedFile)
	}
	if seeded, err := seed.Resume(ctx, cfg.SeedFile, resume); err != nil {
		return fmt.Errorf("seed CV: %w", err)
	} else if seeded {
		slog.Info("seeded the CV", "from", cfg.SeedFile)
	}

	secret := cfg.SessionSecret
	if secret == "" {
		b := make([]byte, 32)
		_, _ = rand.Read(b)
		secret = hex.EncodeToString(b)
		slog.Warn("SESSION_SECRET is not set: sign-ins end when the server restarts")
	}
	auth := httpapi.NewAuthenticator(httpapi.AuthConfig{
		Email: cfg.AdminEmail, PasswordHash: cfg.AdminPasswordHash, Secret: secret, TTL: cfg.SessionTTL,
	})
	if !auth.Configured() {
		slog.Warn("admin sign-in is not set up: set ADMIN_EMAIL and ADMIN_PASSWORD_HASH (go run ./cmd/passwd)")
	}

	mediaDir := ""
	if cfg.Blob == "local" {
		mediaDir = cfg.MediaDir
	}
	router := httpapi.NewRouter(httpapi.Services{
		Profile:    content.Profile,
		Companies:  content.Companies,
		Projects:   content.Projects,
		Apps:       content.Apps,
		Animations: content.Animations,
		Media:      media,
		Content:    content,
		Publish:    publish,
		Resume:     resume,
		Feedback:   usecase.NewFeedbackService(r.feedback, clock, ids),
	}, httpapi.Options{
		Auth:          auth,
		AdminUI:       web.Admin(),
		MediaDir:      mediaDir,
		SiteAssetsDir: siteAssets(cfg.SiteAssetsDir),
		Ready:         r.ready,
		CORSOrigins:   cfg.CORSOrigins,
	})

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      150 * time.Second, // CV tailoring waits on the model
		IdleTimeout:       120 * time.Second,
	}
	errc := make(chan error, 1)
	go func() {
		slog.Info("admin listening", "addr", cfg.Addr, "store", cfg.Store, "blob", cfg.Blob,
			"ai", cfg.OpenAIKey != "", "model", cfg.OpenAIModel)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errc <- err
		}
		close(errc)
	}()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	slog.Info("shutting down")
	sctx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	return srv.Shutdown(sctx)
}
