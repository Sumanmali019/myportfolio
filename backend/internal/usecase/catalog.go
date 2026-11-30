package usecase

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

// Catalog manages one list of entities (companies, projects, apps, animations): ordered,
// validated, with unique ids.
type Catalog[T domain.Entity] struct {
	repo  Repository[T]
	clock Clock
	// newItem returns an empty T (for decoding).
	newItem func() T
}

// NewCatalog builds a catalogue over repo.
func NewCatalog[T domain.Entity](repo Repository[T], clock Clock, newItem func() T) *Catalog[T] {
	return &Catalog[T]{repo: repo, clock: clock, newItem: newItem}
}

// New returns an empty item to decode input into.
func (c *Catalog[T]) New() T { return c.newItem() }

// List returns every item, in order (position, then id).
func (c *Catalog[T]) List(ctx context.Context) ([]T, error) {
	items, err := c.repo.List(ctx)
	if err != nil {
		return nil, fmt.Errorf("list: %w", err)
	}
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].SortKey() != items[j].SortKey() {
			return items[i].SortKey() < items[j].SortKey()
		}
		return items[i].EntityID() < items[j].EntityID()
	})
	return items, nil
}

// Get returns one item.
func (c *Catalog[T]) Get(ctx context.Context, id string) (T, error) {
	return c.repo.Get(ctx, id)
}

// Create adds a new item; its id must be free. Without a position it goes last.
func (c *Catalog[T]) Create(ctx context.Context, item T) (T, error) {
	item.SetEntityID(strings.TrimSpace(item.EntityID()))
	if err := item.Validate(); err != nil {
		return item, err
	}
	if _, err := c.repo.Get(ctx, item.EntityID()); err == nil {
		return item, fmt.Errorf("%q: %w", item.EntityID(), domain.ErrConflict)
	} else if !errors.Is(err, domain.ErrNotFound) {
		return item, err
	}
	if item.SortKey() == 0 {
		all, err := c.repo.List(ctx)
		if err != nil {
			return item, err
		}
		item.SetPosition(len(all) + 1)
	}
	item.Touch(c.clock())
	return item, c.repo.Save(ctx, item.EntityID(), item)
}

// Update replaces an existing item (the id in the path wins over the body's).
func (c *Catalog[T]) Update(ctx context.Context, id string, item T) (T, error) {
	old, err := c.repo.Get(ctx, id)
	if err != nil {
		return item, err
	}
	item.SetEntityID(id)
	if err := item.Validate(); err != nil {
		return item, err
	}
	item.MetaPtr().CreatedAt = old.MetaPtr().CreatedAt
	item.Touch(c.clock())
	return item, c.repo.Save(ctx, id, item)
}

// Delete removes an item.
func (c *Catalog[T]) Delete(ctx context.Context, id string) error {
	if _, err := c.repo.Get(ctx, id); err != nil {
		return err
	}
	return c.repo.Delete(ctx, id)
}

// Reorder sets positions from the order of ids given (ids not listed keep theirs, after).
func (c *Catalog[T]) Reorder(ctx context.Context, ids []string) ([]T, error) {
	items, err := c.List(ctx)
	if err != nil {
		return nil, err
	}
	pos := map[string]int{}
	for i, id := range ids {
		pos[id] = i + 1
	}
	for _, id := range ids {
		found := false
		for _, it := range items {
			if it.EntityID() == id {
				found = true
			}
		}
		if !found {
			return nil, fmt.Errorf("reorder %q: %w", id, domain.ErrNotFound)
		}
	}
	next := len(ids) + 1
	for _, it := range items {
		p, ok := pos[it.EntityID()]
		if !ok {
			p = next
			next++
		}
		if it.SortKey() == p {
			continue
		}
		it.SetPosition(p)
		it.Touch(c.clock())
		if err := c.repo.Save(ctx, it.EntityID(), it); err != nil {
			return nil, err
		}
	}
	return c.List(ctx)
}

// Seed stores an item as is when its id is free (used to import the site's current content).
func (c *Catalog[T]) Seed(ctx context.Context, item T) error {
	if _, err := c.repo.Get(ctx, item.EntityID()); err == nil {
		return nil
	}
	item.Touch(c.clock())
	return c.repo.Save(ctx, item.EntityID(), item)
}
