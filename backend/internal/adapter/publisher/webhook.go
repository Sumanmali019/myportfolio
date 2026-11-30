// Package publisher triggers a site rebuild through a deploy hook (Vercel, Netlify, Cloud
// Build…): an HTTP POST to a secret URL.
package publisher

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"time"
)

// Webhook posts to URL. With no URL it is disabled.
type Webhook struct {
	URL    string
	Client *http.Client
}

// NewWebhook returns a publisher for url (may be empty).
func NewWebhook(url string) *Webhook {
	return &Webhook{URL: url, Client: &http.Client{Timeout: 15 * time.Second}}
}

// Enabled reports whether a hook is configured.
func (w *Webhook) Enabled() bool { return w.URL != "" }

// Trigger calls the hook.
func (w *Webhook) Trigger(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.URL, nil)
	if err != nil {
		return err
	}
	res, err := w.Client.Do(req)
	if err != nil {
		return fmt.Errorf("deploy hook: %w", err)
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	if res.StatusCode >= 300 {
		return fmt.Errorf("deploy hook answered %s", res.Status)
	}
	return nil
}
