// Package config reads the service's settings from the environment (12-factor).
package config

import (
	"errors"
	"os"
	"strings"
	"time"
)

// Config is every setting, with defaults for local development.
type Config struct {
	// Addr to listen on: ADDR, else HOST:PORT (default 127.0.0.1). Containers set HOST=0.0.0.0
	// (Cloud Run sets PORT).
	Addr string
	// Store: "file" (one JSON file, DataFile) or "firestore".
	Store    string
	DataFile string
	// Firebase / Google Cloud. Credentials come from GOOGLE_APPLICATION_CREDENTIALS (a
	// service-account JSON) or the runtime's identity on Cloud Run.
	ProjectID       string
	FirestorePrefix string
	// Blob: "local" (MediaDir, served at /media/) or "firebase" (StorageBucket).
	Blob          string
	MediaDir      string
	StorageBucket string
	StoragePrefix string
	// PublicBaseURL is where this API is reachable (local upload URLs start with it).
	PublicBaseURL string
	// DeployHookURL is POSTed on Publish to rebuild the site. Empty: publishing is skipped.
	DeployHookURL string
	// SiteAssetsDir: the site's src/assets, served at /site-assets/ so the admin can preview
	// images bundled with the site (`asset:` references). Optional.
	SiteAssetsDir string
	// SeedFile: imported once into an empty store (the site's current content).
	SeedFile    string
	CORSOrigins []string
	LogFormat   string
	// ShutdownTimeout bounds graceful shutdown.
	ShutdownTimeout time.Duration

	// Admin sign-in: the one allowed email and its bcrypt password hash (`go run ./cmd/passwd`).
	AdminEmail        string
	AdminPasswordHash string
	// SessionSecret signs sign-in cookies. Set it (any long random string) so sessions survive
	// restarts and work across instances; empty: a random one per process.
	SessionSecret string
	SessionTTL    time.Duration

	// OpenAI, for tailoring the CV to a job description. Empty key: tailoring is off.
	OpenAIKey   string
	OpenAIModel string
}

func env(key, def string) string {
	if v, ok := os.LookupEnv(key); ok && strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return def
}

// Load reads the environment and checks the combination makes sense.
func Load() (Config, error) {
	port := env("PORT", "8080")
	c := Config{
		Addr:            env("ADDR", env("HOST", "127.0.0.1")+":"+port),
		Store:           env("STORE", "file"),
		DataFile:        env("DATA_FILE", "data/portfolio.json"),
		ProjectID:       env("FIREBASE_PROJECT_ID", env("GOOGLE_CLOUD_PROJECT", "")),
		FirestorePrefix: env("FIRESTORE_PREFIX", ""),
		Blob:            env("BLOB", "local"),
		MediaDir:        env("MEDIA_DIR", "data/media"),
		StorageBucket:   env("FIREBASE_STORAGE_BUCKET", ""),
		StoragePrefix:   env("STORAGE_PREFIX", "portfolio/"),
		PublicBaseURL:   strings.TrimRight(env("PUBLIC_BASE_URL", "http://localhost:"+port), "/"),
		DeployHookURL:   env("DEPLOY_HOOK_URL", ""),
		SeedFile:        env("SEED_FILE", "seed/content.json"),
		SiteAssetsDir:   env("SITE_ASSETS_DIR", "../frontend/src/assets"),
		LogFormat:       env("LOG_FORMAT", "text"),
		ShutdownTimeout: 15 * time.Second,

		AdminEmail:        strings.ToLower(env("ADMIN_EMAIL", "")),
		AdminPasswordHash: env("ADMIN_PASSWORD_HASH", ""),
		SessionSecret:     env("SESSION_SECRET", ""),
		SessionTTL:        7 * 24 * time.Hour,
		OpenAIKey:         env("OPENAI_API_KEY", ""),
		OpenAIModel:       env("OPENAI_MODEL", "gpt-4.1"),
	}
	if d, err := time.ParseDuration(env("SESSION_TTL", "")); err == nil && d > 0 {
		c.SessionTTL = d
	}
	if o := env("CORS_ORIGINS", ""); o != "" {
		for _, s := range strings.Split(o, ",") {
			c.CORSOrigins = append(c.CORSOrigins, strings.TrimSpace(s))
		}
	}
	var errs []error
	if c.AdminPasswordHash != "" && !strings.HasPrefix(c.AdminPasswordHash, "$2") {
		errs = append(errs, errors.New("ADMIN_PASSWORD_HASH must be a bcrypt hash (go run ./cmd/passwd)"))
	}
	switch c.Store {
	case "file":
	case "firestore":
		if c.ProjectID == "" {
			errs = append(errs, errors.New("STORE=firestore needs FIREBASE_PROJECT_ID"))
		}
	default:
		errs = append(errs, errors.New(`STORE must be "file" or "firestore"`))
	}
	switch c.Blob {
	case "local":
	case "firebase":
		if c.StorageBucket == "" {
			errs = append(errs, errors.New("BLOB=firebase needs FIREBASE_STORAGE_BUCKET"))
		}
	default:
		errs = append(errs, errors.New(`BLOB must be "local" or "firebase"`))
	}
	return c, errors.Join(errs...)
}
