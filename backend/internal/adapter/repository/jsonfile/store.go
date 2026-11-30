// Package jsonfile stores entities in one JSON file on disk: for local development and tests,
// no credentials needed. Writes are atomic (temp file + rename) and serialised.
package jsonfile

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

// Store is the file: collection → id → document.
type Store struct {
	path string
	mu   sync.RWMutex
	data map[string]map[string]json.RawMessage
}

// Open loads the file at path (an empty store when it does not exist yet).
func Open(path string) (*Store, error) {
	s := &Store{path: path, data: map[string]map[string]json.RawMessage{}}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, fmt.Errorf("open store: %w", err)
	}
	if len(b) > 0 {
		if err := json.Unmarshal(b, &s.data); err != nil {
			return nil, fmt.Errorf("parse store %s: %w", path, err)
		}
	}
	return s, nil
}

func (s *Store) flush() error {
	b, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// Collection is a typed view of one collection.
type Collection[T any] struct {
	s    *Store
	name string
}

// NewCollection returns the collection called name.
func NewCollection[T any](s *Store, name string) *Collection[T] {
	return &Collection[T]{s: s, name: name}
}

func (c *Collection[T]) List(_ context.Context) ([]T, error) {
	c.s.mu.RLock()
	defer c.s.mu.RUnlock()
	out := make([]T, 0, len(c.s.data[c.name]))
	for id, raw := range c.s.data[c.name] {
		var v T
		if err := json.Unmarshal(raw, &v); err != nil {
			return nil, fmt.Errorf("%s/%s: %w", c.name, id, err)
		}
		out = append(out, v)
	}
	return out, nil
}

func (c *Collection[T]) Get(_ context.Context, id string) (T, error) {
	c.s.mu.RLock()
	defer c.s.mu.RUnlock()
	var v T
	raw, ok := c.s.data[c.name][id]
	if !ok {
		return v, fmt.Errorf("%s/%s: %w", c.name, id, domain.ErrNotFound)
	}
	return v, json.Unmarshal(raw, &v)
}

func (c *Collection[T]) Save(_ context.Context, id string, v T) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	c.s.mu.Lock()
	defer c.s.mu.Unlock()
	if c.s.data[c.name] == nil {
		c.s.data[c.name] = map[string]json.RawMessage{}
	}
	c.s.data[c.name][id] = raw
	return c.s.flush()
}

func (c *Collection[T]) Delete(_ context.Context, id string) error {
	c.s.mu.Lock()
	defer c.s.mu.Unlock()
	if _, ok := c.s.data[c.name][id]; !ok {
		return fmt.Errorf("%s/%s: %w", c.name, id, domain.ErrNotFound)
	}
	delete(c.s.data[c.name], id)
	return c.s.flush()
}
