// Package seed imports a content bundle (the site's current content, exported by
// scripts/content/export.mjs) into an empty store, so the admin starts from what is live.
package seed

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"

	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

// FromFile seeds from path when the store has no profile yet. A missing file is not an error.
// Items that already exist are left alone.
func FromFile(ctx context.Context, path string, c *usecase.ContentService) (bool, error) {
	if _, err := c.Profile.Get(ctx); err == nil {
		return false, nil
	} else if !errors.Is(err, domain.ErrNotFound) {
		return false, err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	var b domain.Bundle
	if err := json.Unmarshal(data, &b); err != nil {
		return false, fmt.Errorf("seed %s: %w", path, err)
	}
	if b.Profile == nil {
		return false, fmt.Errorf("seed %s: no profile", path)
	}
	for i, it := range b.Companies {
		it.Position = i + 1
		if err := c.Companies.Seed(ctx, it); err != nil {
			return false, err
		}
	}
	for i, it := range b.Projects {
		it.Position = i + 1
		if err := c.Projects.Seed(ctx, it); err != nil {
			return false, err
		}
	}
	for i, it := range b.Apps {
		it.Position = i + 1
		if err := c.Apps.Seed(ctx, it); err != nil {
			return false, err
		}
	}
	for i, it := range b.Animations {
		it.Position = i + 1
		it.Wired = true
		if err := c.Animations.Seed(ctx, it); err != nil {
			return false, err
		}
	}
	// The profile last: its presence marks the store as seeded.
	if _, err := c.Profile.Update(ctx, b.Profile); err != nil {
		return false, fmt.Errorf("seed profile: %w", err)
	}
	return true, nil
}

// Resume seeds the CV from the bundle's "resume" when no CV has been saved yet.
func Resume(ctx context.Context, path string, s *usecase.ResumeService) (bool, error) {
	if ok, err := s.Exists(ctx); err != nil || ok {
		return false, err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	var b domain.Bundle
	if err := json.Unmarshal(data, &b); err != nil {
		return false, fmt.Errorf("seed %s: %w", path, err)
	}
	if b.Resume == nil {
		return false, nil
	}
	return true, s.Seed(ctx, b.Resume)
}
