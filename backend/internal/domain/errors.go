// Package domain holds the portfolio's entities and their rules. It depends on nothing else in
// the module: use cases, adapters and transports depend on it, never the other way round.
package domain

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"sort"
	"strings"
)

var (
	// ErrNotFound is returned when an entity does not exist.
	ErrNotFound = errors.New("not found")
	// ErrConflict is returned when creating an entity whose id is taken.
	ErrConflict = errors.New("already exists")
)

// ValidationError lists what is wrong with an entity, field by field.
type ValidationError struct {
	Fields map[string]string `json:"fields"`
}

func (e *ValidationError) Error() string {
	keys := make([]string, 0, len(e.Fields))
	for k := range e.Fields {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, fmt.Sprintf("%s: %s", k, e.Fields[k]))
	}
	return "invalid: " + strings.Join(parts, "; ")
}

var (
	keyRe   = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	sceneRe = regexp.MustCompile(`^\d\d-[a-z0-9-]+$`)
)

// checks collects field errors; err() returns nil when there are none.
type checks map[string]string

func (c checks) add(field, msg string) {
	if _, ok := c[field]; !ok {
		c[field] = msg
	}
}

func (c checks) required(field, v string) {
	if strings.TrimSpace(v) == "" {
		c.add(field, "required")
	}
}

func (c checks) key(field, v string) {
	if !keyRe.MatchString(v) {
		c.add(field, "lowercase letters, digits and dashes (e.g. my-app)")
	}
}

func (c checks) httpsURL(field, v string, required bool) {
	if v == "" {
		if required {
			c.add(field, "required")
		}
		return
	}
	u, err := url.Parse(v)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		c.add(field, "must be an https:// URL")
	}
}

// mediaRef: an uploaded file's URL, a site path (/…) or a bundled asset (asset:apps/x.webp).
func (c checks) mediaRef(field, v string, required bool) {
	if v == "" {
		if required {
			c.add(field, "required")
		}
		return
	}
	if strings.HasPrefix(v, "/") || strings.HasPrefix(v, "asset:") {
		return
	}
	// Local development serves uploads over plain http from this machine.
	if u, err := url.Parse(v); err == nil && u.Scheme == "http" &&
		(u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1") {
		return
	}
	c.httpsURL(field, v, required)
}

func (c checks) color(field, v string) {
	if !colorRe.MatchString(v) {
		c.add(field, "colour as #rrggbb")
	}
}

func (c checks) nonEmptyItems(field string, items []string) {
	for i, s := range items {
		if strings.TrimSpace(s) == "" {
			c.add(fmt.Sprintf("%s[%d]", field, i), "must not be empty")
		}
	}
}

func (c checks) err() error {
	if len(c) == 0 {
		return nil
	}
	return &ValidationError{Fields: c}
}
