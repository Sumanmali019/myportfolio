// Package firestore stores entities in Cloud Firestore (the Firebase project's database).
// Documents are the entities' JSON (the same field names as the API), so the domain needs no
// Firestore tags.
package firestore

import (
	"context"
	"encoding/json"
	"fmt"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

// Collection is a typed Firestore collection.
type Collection[T any] struct {
	ref *firestore.CollectionRef
}

// NewCollection returns the collection `prefix + name` (prefix separates environments,
// e.g. "dev_").
func NewCollection[T any](client *firestore.Client, prefix, name string) *Collection[T] {
	return &Collection[T]{ref: client.Collection(prefix + name)}
}

func decode[T any](data map[string]any) (T, error) {
	var v T
	b, err := json.Marshal(data)
	if err != nil {
		return v, err
	}
	return v, json.Unmarshal(b, &v)
}

func (c *Collection[T]) List(ctx context.Context) ([]T, error) {
	it := c.ref.Documents(ctx)
	defer it.Stop()
	out := []T{}
	for {
		doc, err := it.Next()
		if err == iterator.Done {
			return out, nil
		}
		if err != nil {
			return nil, fmt.Errorf("firestore list %s: %w", c.ref.ID, err)
		}
		v, err := decode[T](doc.Data())
		if err != nil {
			return nil, fmt.Errorf("firestore %s/%s: %w", c.ref.ID, doc.Ref.ID, err)
		}
		out = append(out, v)
	}
}

func (c *Collection[T]) Get(ctx context.Context, id string) (T, error) {
	var zero T
	doc, err := c.ref.Doc(id).Get(ctx)
	if status.Code(err) == codes.NotFound {
		return zero, fmt.Errorf("%s/%s: %w", c.ref.ID, id, domain.ErrNotFound)
	}
	if err != nil {
		return zero, fmt.Errorf("firestore get %s/%s: %w", c.ref.ID, id, err)
	}
	return decode[T](doc.Data())
}

func (c *Collection[T]) Save(ctx context.Context, id string, v T) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	var data map[string]any
	if err := json.Unmarshal(b, &data); err != nil {
		return err
	}
	if _, err := c.ref.Doc(id).Set(ctx, data); err != nil {
		return fmt.Errorf("firestore save %s/%s: %w", c.ref.ID, id, err)
	}
	return nil
}

func (c *Collection[T]) Delete(ctx context.Context, id string) error {
	if _, err := c.ref.Doc(id).Delete(ctx); err != nil {
		return fmt.Errorf("firestore delete %s/%s: %w", c.ref.ID, id, err)
	}
	return nil
}
