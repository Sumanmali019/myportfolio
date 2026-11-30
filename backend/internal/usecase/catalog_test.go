package usecase_test

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/sumanm/portfolio-admin/internal/adapter/repository/jsonfile"
	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

func clock() time.Time { return time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC) }

func newProjects(t *testing.T) *usecase.Catalog[*domain.Project] {
	t.Helper()
	s, err := jsonfile.Open(filepath.Join(t.TempDir(), "db.json"))
	if err != nil {
		t.Fatal(err)
	}
	return usecase.NewCatalog(jsonfile.NewCollection[*domain.Project](s, "projects"), clock,
		func() *domain.Project { return &domain.Project{} })
}

func project(id string) *domain.Project {
	return &domain.Project{ID: id, Name: strings.ToUpper(id), URL: "https://" + id + ".example", Summary: "s", Stack: []string{"Go"}}
}

func TestCatalogCreateGetConflict(t *testing.T) {
	ctx := context.Background()
	c := newProjects(t)
	created, err := c.Create(ctx, project("alpha"))
	if err != nil {
		t.Fatal(err)
	}
	if created.Position != 1 || !created.CreatedAt.Equal(clock()) {
		t.Fatalf("got %+v", created.Meta)
	}
	if _, err := c.Create(ctx, project("alpha")); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("want conflict, got %v", err)
	}
	got, err := c.Get(ctx, "alpha")
	if err != nil || got.Name != "ALPHA" {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestCatalogValidatesAndKeepsCreated(t *testing.T) {
	ctx := context.Background()
	c := newProjects(t)
	if _, err := c.Create(ctx, &domain.Project{ID: "x"}); err == nil {
		t.Fatal("want validation error")
	}
	p, _ := c.Create(ctx, project("beta"))
	upd := project("ignored-body-id")
	upd.Name = "Beta 2"
	out, err := c.Update(ctx, "beta", upd)
	if err != nil {
		t.Fatal(err)
	}
	if out.ID != "beta" || !out.CreatedAt.Equal(p.CreatedAt) {
		t.Fatalf("got %+v", out)
	}
	if _, err := c.Update(ctx, "missing", project("missing")); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("want not found, got %v", err)
	}
}

func TestCatalogReorderAndDelete(t *testing.T) {
	ctx := context.Background()
	c := newProjects(t)
	for _, id := range []string{"a", "b", "c"} {
		if _, err := c.Create(ctx, project(id)); err != nil {
			t.Fatal(err)
		}
	}
	items, err := c.Reorder(ctx, []string{"c", "a"})
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, it := range items {
		ids = append(ids, it.ID)
	}
	if strings.Join(ids, ",") != "c,a,b" {
		t.Fatalf("order %v", ids)
	}
	if _, err := c.Reorder(ctx, []string{"zzz"}); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("want not found, got %v", err)
	}
	if err := c.Delete(ctx, "a"); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete(ctx, "a"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("want not found, got %v", err)
	}
}
