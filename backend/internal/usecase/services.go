package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"path"
	"regexp"
	"sort"
	"strings"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

/* ------------------------------------------------------------------ profile */

// ProfileID is the profile's id in its repository (there is one profile).
const ProfileID = "main"

// ProfileService reads and edits the one profile.
type ProfileService struct {
	repo  Repository[*domain.Profile]
	clock Clock
}

// NewProfileService builds the profile service.
func NewProfileService(repo Repository[*domain.Profile], clock Clock) *ProfileService {
	return &ProfileService{repo: repo, clock: clock}
}

// Get returns the profile (domain.ErrNotFound before it is set up).
func (s *ProfileService) Get(ctx context.Context) (*domain.Profile, error) {
	return s.repo.Get(ctx, ProfileID)
}

// Update validates and stores the profile.
func (s *ProfileService) Update(ctx context.Context, p *domain.Profile) (*domain.Profile, error) {
	if err := p.Validate(); err != nil {
		return nil, err
	}
	p.UpdatedAt = s.clock()
	return p, s.repo.Save(ctx, ProfileID, p)
}

/* ------------------------------------------------------------------ media */

// MaxUpload is the largest file the admin may upload.
const MaxUpload = 15 << 20

// AllowedMedia: content type → file extension.
var AllowedMedia = map[string]string{
	"image/png":        ".png",
	"image/jpeg":       ".jpg",
	"image/webp":       ".webp",
	"image/svg+xml":    ".svg",
	"image/gif":        ".gif",
	"application/json": ".json",
	"application/pdf":  ".pdf",
}

var unsafeName = regexp.MustCompile(`[^a-z0-9.-]+`)

// MediaService stores uploads and keeps a library of them.
type MediaService struct {
	blobs BlobStore
	repo  Repository[*domain.Media]
	clock Clock
	ids   IDGen
}

// NewMediaService builds the media service.
func NewMediaService(blobs BlobStore, repo Repository[*domain.Media], clock Clock, ids IDGen) *MediaService {
	return &MediaService{blobs: blobs, repo: repo, clock: clock, ids: ids}
}

// Upload stores a file under folder (e.g. "apps", "animations") and records it. Files are
// named by content hash, so uploading the same file twice gives the same URL.
func (s *MediaService) Upload(ctx context.Context, folder, name, contentType string, r io.Reader) (*domain.Media, error) {
	contentType = strings.TrimSpace(strings.Split(contentType, ";")[0])
	ext, ok := AllowedMedia[contentType]
	if !ok {
		return nil, &domain.ValidationError{Fields: map[string]string{"file": "unsupported file type " + contentType}}
	}
	data, err := io.ReadAll(io.LimitReader(r, MaxUpload+1))
	if err != nil {
		return nil, fmt.Errorf("read upload: %w", err)
	}
	if len(data) > MaxUpload {
		return nil, &domain.ValidationError{Fields: map[string]string{"file": "larger than 15 MB"}}
	}
	if len(data) == 0 {
		return nil, &domain.ValidationError{Fields: map[string]string{"file": "empty file"}}
	}
	sum := sha256.Sum256(data)
	base := strings.TrimSuffix(strings.ToLower(path.Base(name)), path.Ext(name))
	base = strings.Trim(unsafeName.ReplaceAllString(base, "-"), "-")
	if base == "" {
		base = "file"
	}
	folder = strings.Trim(unsafeName.ReplaceAllString(strings.ToLower(folder), "-"), "-")
	if folder == "" {
		folder = "misc"
	}
	p := fmt.Sprintf("%s/%s-%s%s", folder, base, hex.EncodeToString(sum[:])[:12], ext)
	url, err := s.blobs.Put(ctx, p, contentType, bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("store upload: %w", err)
	}
	m := &domain.Media{
		ID: s.ids(), Name: name, Path: p, URL: url,
		ContentType: contentType, Size: int64(len(data)), CreatedAt: s.clock(),
	}
	return m, s.repo.Save(ctx, m.ID, m)
}

// List returns the media library.
func (s *MediaService) List(ctx context.Context) ([]*domain.Media, error) {
	return s.repo.List(ctx)
}

// Delete removes a file from the library and the store.
func (s *MediaService) Delete(ctx context.Context, id string) error {
	m, err := s.repo.Get(ctx, id)
	if err != nil {
		return err
	}
	if err := s.blobs.Delete(ctx, m.Path); err != nil {
		return fmt.Errorf("delete file: %w", err)
	}
	return s.repo.Delete(ctx, id)
}

/* ------------------------------------------------------------------ animations */

// AnimationService manages Lottie slots: the catalogue plus checked uploads.
type AnimationService struct {
	*Catalog[*domain.Animation]
	media *MediaService
}

// NewAnimationService builds the animation service.
func NewAnimationService(cat *Catalog[*domain.Animation], media *MediaService) *AnimationService {
	return &AnimationService{Catalog: cat, media: media}
}

// UploadFile checks a Lottie file, stores it and puts it in the slot.
func (s *AnimationService) UploadFile(ctx context.Context, id, name string, r io.Reader) (*domain.Animation, error) {
	a, err := s.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(io.LimitReader(r, MaxUpload+1))
	if err != nil {
		return nil, err
	}
	info, err := domain.ParseLottie(data)
	if err != nil {
		return nil, err
	}
	m, err := s.media.Upload(ctx, "animations", name, "application/json", bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	a.File = m.URL
	a.Info = &info
	return s.Update(ctx, id, a)
}

// ResetFile puts the slot back on the animation bundled with the site.
func (s *AnimationService) ResetFile(ctx context.Context, id string) (*domain.Animation, error) {
	a, err := s.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	a.File, a.Info = "", nil
	return s.Update(ctx, id, a)
}

/* ------------------------------------------------------------------ content & publishing */

// ContentService assembles the bundle the site builds from.
type ContentService struct {
	Profile    *ProfileService
	Companies  *Catalog[*domain.Company]
	Projects   *Catalog[*domain.Project]
	Apps       *Catalog[*domain.App]
	Animations *AnimationService
	// Resumes holds the CV; the bundle carries the published one (nil before the first publish).
	Resumes Repository[*domain.Resume]
}

// Bundle returns everything the site needs, with a version that changes when content does.
func (s *ContentService) Bundle(ctx context.Context) (*domain.Bundle, error) {
	p, err := s.Profile.Get(ctx)
	if err != nil {
		return nil, fmt.Errorf("profile: %w", err)
	}
	b := &domain.Bundle{Profile: p}
	if b.Companies, err = s.Companies.List(ctx); err != nil {
		return nil, err
	}
	if b.Projects, err = s.Projects.List(ctx); err != nil {
		return nil, err
	}
	if b.Apps, err = s.Apps.List(ctx); err != nil {
		return nil, err
	}
	if b.Animations, err = s.Animations.List(ctx); err != nil {
		return nil, err
	}
	latest := p.UpdatedAt
	if s.Resumes != nil {
		cv, err := s.Resumes.Get(ctx, ResumePublishedID)
		switch {
		case err == nil:
			b.Resume = cv
			if cv.PublishedAt != nil && cv.PublishedAt.After(latest) {
				latest = *cv.PublishedAt
			}
		case !errors.Is(err, domain.ErrNotFound):
			return nil, fmt.Errorf("resume: %w", err)
		}
	}
	for _, t := range []func() []domain.Entity{
		func() []domain.Entity { return toEntities(b.Companies) },
		func() []domain.Entity { return toEntities(b.Projects) },
		func() []domain.Entity { return toEntities(b.Apps) },
		func() []domain.Entity { return toEntities(b.Animations) },
	} {
		for _, e := range t() {
			if u := e.MetaPtr().UpdatedAt; u.After(latest) {
				latest = u
			}
		}
	}
	b.Version = latest.UTC().Format("20060102T150405Z")
	return b, nil
}

func toEntities[T domain.Entity](items []T) []domain.Entity {
	out := make([]domain.Entity, len(items))
	for i, it := range items {
		out[i] = it
	}
	return out
}

// PublishService takes the content live: it checks the bundle, then triggers a site rebuild.
type PublishService struct {
	content   *ContentService
	publisher Publisher
	repo      Repository[*domain.Publish]
	clock     Clock
	ids       IDGen
}

// NewPublishService builds the publish service.
func NewPublishService(content *ContentService, pub Publisher, repo Repository[*domain.Publish], clock Clock, ids IDGen) *PublishService {
	return &PublishService{content: content, publisher: pub, repo: repo, clock: clock, ids: ids}
}

// Publish validates the content and asks for a rebuild. The attempt is always recorded.
func (s *PublishService) Publish(ctx context.Context) (*domain.Publish, error) {
	rec := &domain.Publish{ID: s.ids(), At: s.clock()}
	_, err := s.content.Bundle(ctx)
	switch {
	case err != nil:
		rec.Status, rec.Message = domain.PublishFailed, "content is incomplete: "+err.Error()
	case !s.publisher.Enabled():
		rec.Status, rec.Message = domain.PublishSkipped, "no deploy hook configured (DEPLOY_HOOK_URL)"
	default:
		if terr := s.publisher.Trigger(ctx); terr != nil {
			rec.Status, rec.Message = domain.PublishFailed, terr.Error()
			err = terr
		} else {
			rec.Status, rec.Message = domain.PublishTriggered, "site rebuild started"
		}
	}
	if serr := s.repo.Save(ctx, rec.ID, rec); serr != nil {
		return rec, errors.Join(err, serr)
	}
	return rec, err
}

// History returns past publishes, newest first.
func (s *PublishService) History(ctx context.Context) ([]*domain.Publish, error) {
	items, err := s.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	sort.Slice(items, func(i, j int) bool { return items[i].At.After(items[j].At) })
	return items, nil
}
