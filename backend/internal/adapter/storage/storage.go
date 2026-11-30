// Package storage keeps uploaded files: on local disk (development) or in Firebase Storage.
package storage

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	gcs "cloud.google.com/go/storage"
	"github.com/google/uuid"
)

// Local writes files under Dir and serves them at BaseURL (the API mounts Dir at /media/).
type Local struct {
	Dir     string
	BaseURL string
}

func (l *Local) full(p string) (string, error) {
	clean := filepath.Clean("/" + p)
	if strings.Contains(clean, "..") {
		return "", errors.New("bad path")
	}
	return filepath.Join(l.Dir, clean), nil
}

// Put stores the file and returns its URL.
func (l *Local) Put(_ context.Context, p, _ string, r io.Reader) (string, error) {
	full, err := l.full(p)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		return "", err
	}
	f, err := os.Create(full)
	if err != nil {
		return "", err
	}
	defer f.Close()
	if _, err := io.Copy(f, r); err != nil {
		return "", err
	}
	return strings.TrimRight(l.BaseURL, "/") + "/media/" + p, nil
}

// Delete removes the file (a missing file is not an error).
func (l *Local) Delete(_ context.Context, p string) error {
	full, err := l.full(p)
	if err != nil {
		return err
	}
	if err := os.Remove(full); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Firebase stores files in a Firebase Storage bucket and returns Firebase download URLs
// (tokened, so the bucket can stay private).
type Firebase struct {
	Client *gcs.Client
	Bucket string
	// Prefix separates environments inside the bucket (e.g. "portfolio/").
	Prefix string
}

// Put uploads the file.
func (f *Firebase) Put(ctx context.Context, p, contentType string, r io.Reader) (string, error) {
	name := f.Prefix + p
	token := uuid.NewString()
	w := f.Client.Bucket(f.Bucket).Object(name).NewWriter(ctx)
	w.ContentType = contentType
	w.CacheControl = "public, max-age=31536000, immutable"
	w.Metadata = map[string]string{"firebaseStorageDownloadTokens": token}
	if _, err := io.Copy(w, r); err != nil {
		_ = w.Close()
		return "", fmt.Errorf("upload %s: %w", name, err)
	}
	if err := w.Close(); err != nil {
		return "", fmt.Errorf("upload %s: %w", name, err)
	}
	return fmt.Sprintf("https://firebasestorage.googleapis.com/v0/b/%s/o/%s?alt=media&token=%s",
		f.Bucket, url.PathEscape(name), token), nil
}

// Delete removes the file (a missing file is not an error).
func (f *Firebase) Delete(ctx context.Context, p string) error {
	err := f.Client.Bucket(f.Bucket).Object(f.Prefix + p).Delete(ctx)
	if errors.Is(err, gcs.ErrObjectNotExist) {
		return nil
	}
	return err
}
