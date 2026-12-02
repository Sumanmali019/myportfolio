// Command migrate-assets moves the images the store still takes from the site's bundle
// (`asset:apps/x.webp`, from the first seed) into the blob store (Firebase Storage) and points
// the apps and projects at the uploaded copies, so the hosted admin can show every image.
//
// One-off, run where the site's src/assets is on disk, with the same settings as the API:
//
//	SITE_ASSETS_DIR=../frontend/src/assets go run ./cmd/migrate-assets            # dry run
//	SITE_ASSETS_DIR=../frontend/src/assets go run ./cmd/migrate-assets -apply
//
// Idempotent: references already migrated are left alone; files are named by content hash.
package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"mime"
	"os"
	"path/filepath"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	gcs "cloud.google.com/go/storage"
	"github.com/google/uuid"

	fsrepo "github.com/sumanm/portfolio-admin/internal/adapter/repository/firestore"
	"github.com/sumanm/portfolio-admin/internal/adapter/repository/jsonfile"
	"github.com/sumanm/portfolio-admin/internal/adapter/storage"
	"github.com/sumanm/portfolio-admin/internal/config"
	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

func main() {
	apply := flag.Bool("apply", false, "write the changes (default: only report them)")
	flag.Parse()
	if err := run(*apply); err != nil {
		slog.Error("migrate-assets", "err", err)
		os.Exit(1)
	}
}

func run(apply bool) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx := context.Background()
	clock := func() time.Time { return time.Now().UTC() }

	var (
		apps     usecase.Repository[*domain.App]
		projects usecase.Repository[*domain.Project]
		mediaRp  usecase.Repository[*domain.Media]
		blobs    usecase.BlobStore
	)
	if cfg.Store == "firestore" {
		c, err := firestore.NewClient(ctx, cfg.ProjectID)
		if err != nil {
			return err
		}
		defer c.Close()
		apps = fsrepo.NewCollection[*domain.App](c, cfg.FirestorePrefix, "apps")
		projects = fsrepo.NewCollection[*domain.Project](c, cfg.FirestorePrefix, "projects")
		mediaRp = fsrepo.NewCollection[*domain.Media](c, cfg.FirestorePrefix, "media")
	} else {
		s, err := jsonfile.Open(cfg.DataFile)
		if err != nil {
			return err
		}
		apps = jsonfile.NewCollection[*domain.App](s, "apps")
		projects = jsonfile.NewCollection[*domain.Project](s, "projects")
		mediaRp = jsonfile.NewCollection[*domain.Media](s, "media")
	}
	if cfg.Blob == "firebase" {
		c, err := gcs.NewClient(ctx)
		if err != nil {
			return err
		}
		defer c.Close()
		blobs = &storage.Firebase{Client: c, Bucket: cfg.StorageBucket, Prefix: cfg.StoragePrefix}
	} else {
		blobs = &storage.Local{Dir: cfg.MediaDir, BaseURL: cfg.PublicBaseURL}
	}
	media := usecase.NewMediaService(blobs, mediaRp, clock, uuid.NewString)

	uploaded := map[string]string{}
	moved := 0
	// migrate returns the new URL for an `asset:` reference (or ref unchanged).
	migrate := func(ref string) (string, error) {
		if !strings.HasPrefix(ref, "asset:") {
			return ref, nil
		}
		if u, ok := uploaded[ref]; ok {
			return u, nil
		}
		rel := strings.TrimPrefix(ref, "asset:")
		path := filepath.Join(cfg.SiteAssetsDir, filepath.FromSlash(rel))
		moved++
		if !apply {
			fmt.Printf("  would upload %s\n", rel)
			uploaded[ref] = ref
			return ref, nil
		}
		f, err := os.Open(path)
		if err != nil {
			return "", fmt.Errorf("%s: %w (set SITE_ASSETS_DIR to the site's src/assets)", ref, err)
		}
		defer f.Close()
		ct := mime.TypeByExtension(filepath.Ext(path))
		if ct == "" {
			ct = "image/webp"
		}
		m, err := media.Upload(ctx, filepath.Dir(rel), filepath.Base(rel), ct, f)
		if err != nil {
			return "", fmt.Errorf("%s: %w", ref, err)
		}
		fmt.Printf("  uploaded %s\n", rel)
		uploaded[ref] = m.URL
		return m.URL, nil
	}

	all, err := apps.List(ctx)
	if err != nil {
		return err
	}
	for _, a := range all {
		s := a.Showcase
		if s == nil {
			continue
		}
		before := moved
		if s.Logo, err = migrate(s.Logo); err != nil {
			return err
		}
		for i := range s.Shots {
			if s.Shots[i].URL, err = migrate(s.Shots[i].URL); err != nil {
				return err
			}
		}
		if moved > before && apply {
			a.Touch(clock())
			if err := apps.Save(ctx, a.ID, a); err != nil {
				return err
			}
			fmt.Printf("app %s: %d images moved\n", a.ID, moved-before)
		}
	}
	ps, err := projects.List(ctx)
	if err != nil {
		return err
	}
	for _, p := range ps {
		before := moved
		if p.Logo, err = migrate(p.Logo); err != nil {
			return err
		}
		if moved > before && apply {
			p.Touch(clock())
			if err := projects.Save(ctx, p.ID, p); err != nil {
				return err
			}
			fmt.Printf("project %s: logo moved\n", p.ID)
		}
	}
	if !apply {
		fmt.Printf("%d references to migrate (dry run; add -apply to write)\n", moved)
	} else {
		fmt.Printf("done: %d references, %d files uploaded\n", moved, len(uploaded))
	}
	return nil
}
