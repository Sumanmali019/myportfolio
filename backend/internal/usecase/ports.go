// Package usecase is the application layer: what the admin can do with the portfolio. It
// defines the ports it needs (storage, files, publishing) and adapters implement them.
package usecase

import (
	"context"
	"io"
	"time"
)

// Repository stores one kind of entity by id. Implementations return domain.ErrNotFound for
// missing ids.
type Repository[T any] interface {
	List(ctx context.Context) ([]T, error)
	Get(ctx context.Context, id string) (T, error)
	Save(ctx context.Context, id string, v T) error
	Delete(ctx context.Context, id string) error
}

// BlobStore keeps uploaded files and returns their public URL.
type BlobStore interface {
	Put(ctx context.Context, path, contentType string, r io.Reader) (url string, err error)
	Delete(ctx context.Context, path string) error
}

// Publisher asks the site to rebuild with the current content (e.g. a Vercel deploy hook).
// Enabled reports whether one is configured.
type Publisher interface {
	Trigger(ctx context.Context) error
	Enabled() bool
}

// Clock returns the current time (swapped in tests).
type Clock func() time.Time

// IDGen returns a new unique id.
type IDGen func() string
