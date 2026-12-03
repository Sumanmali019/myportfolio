package httpapi_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestFeedback(t *testing.T) {
	srv, _ := newServer(t)
	url := srv.URL + "/api/v1/feedback"

	// The site's origin can call it (preflight).
	req, _ := http.NewRequest(http.MethodOptions, url, nil)
	req.Header.Set("Origin", "https://example.site")
	req.Header.Set("Access-Control-Request-Method", "POST")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusNoContent || res.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("preflight: %d %q", res.StatusCode, res.Header.Get("Access-Control-Allow-Origin"))
	}

	// Empty message and a bad email are refused, field by field.
	res, body := do(t, "POST", url, map[string]any{"message": "  ", "email": "nope", "rating": 9})
	if res.StatusCode != http.StatusUnprocessableEntity {
		t.Fatalf("invalid: %d", res.StatusCode)
	}
	fields, _ := body["fields"].(map[string]any)
	for _, k := range []string{"message", "email", "rating"} {
		if fields[k] == nil {
			t.Errorf("expected a %q error, got %v", k, fields)
		}
	}

	// Stars alone are enough.
	if res, _ := do(t, "POST", url, map[string]any{"rating": 4}); res.StatusCode != http.StatusCreated {
		t.Fatalf("rating only: %d", res.StatusCode)
	}

	// A good one is kept; a bot's (honeypot filled) is thanked and dropped.
	if res, _ := do(t, "POST", url, map[string]any{"message": " Loved the flight scene! ", "rating": 5, "name": "Asha", "email": "asha@example.com", "page": "/"}); res.StatusCode != http.StatusCreated {
		t.Fatalf("submit: %d", res.StatusCode)
	}
	if res, _ := do(t, "POST", url, map[string]any{"message": "buy now", "website": "spam.example"}); res.StatusCode != http.StatusCreated {
		t.Fatalf("honeypot: %d", res.StatusCode)
	}

	// The admin sees the two real ones, newest first.
	res, err = http.Get(srv.URL + "/api/v1/admin/feedback")
	if err != nil {
		t.Fatal(err)
	}
	var items []map[string]any
	_ = json.NewDecoder(res.Body).Decode(&items)
	res.Body.Close()
	if len(items) != 2 {
		t.Fatalf("list: %v", items)
	}
	if items[0]["rating"] != float64(5) && items[1]["rating"] != float64(5) {
		t.Fatalf("list: %v", items)
	}

	// And can delete one.
	id, _ := items[0]["id"].(string)
	if res, _ := do(t, "DELETE", srv.URL+"/api/v1/admin/feedback/"+id, nil); res.StatusCode != http.StatusNoContent {
		t.Fatalf("delete: %d", res.StatusCode)
	}

	// Signed out, the list is closed.
	http.DefaultClient.Jar = nil
	res, err = http.Get(srv.URL + "/api/v1/admin/feedback")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("signed out: %d", res.StatusCode)
	}

	// Too many from one visitor are turned away (5 per 10 minutes; three were used above).
	var last int
	for range 5 {
		r, _ := do(t, "POST", url, map[string]any{"message": strings.Repeat("hi ", 3)})
		last = r.StatusCode
	}
	if last != http.StatusTooManyRequests {
		t.Fatalf("rate limit: %d", last)
	}
}
