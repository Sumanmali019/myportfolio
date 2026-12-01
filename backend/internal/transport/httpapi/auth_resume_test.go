package httpapi_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestAuth(t *testing.T) {
	srv, _ := newServer(t)

	// Signed in (newServer): /me answers.
	if res, body := do(t, "GET", srv.URL+"/api/v1/auth/me", nil); res.StatusCode != 200 || body["email"] != testEmail {
		t.Fatalf("me: %d %v", res.StatusCode, body)
	}
	if res, _ := do(t, "POST", srv.URL+"/api/v1/auth/logout", nil); res.StatusCode != http.StatusNoContent {
		t.Fatalf("logout: %d", res.StatusCode)
	}
	// Signed out: admin routes are closed, probes are not.
	if res, _ := do(t, "GET", srv.URL+"/api/v1/admin/apps", nil); res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("admin without session: %d", res.StatusCode)
	}
	if res, _ := do(t, "GET", srv.URL+"/healthz", nil); res.StatusCode != 200 {
		t.Fatalf("healthz: %d", res.StatusCode)
	}
	// Wrong password, wrong email.
	for _, c := range []map[string]string{
		{"email": testEmail, "password": "nope nope nope"},
		{"email": "other@example.com", "password": testPassword},
	} {
		if res, _ := do(t, "POST", srv.URL+"/api/v1/auth/login", c); res.StatusCode != http.StatusUnauthorized {
			t.Fatalf("bad login %v: %d", c, res.StatusCode)
		}
	}
	// A forged session cookie.
	req, _ := http.NewRequest("GET", srv.URL+"/api/v1/admin/apps", nil)
	req.AddCookie(&http.Cookie{Name: "admin_session", Value: "eyJlIjoiYWRtaW5AZXhhbXBsZS5jb20iLCJ4Ijo5OTk5OTk5OTk5fQ.forged"})
	if res, err := (&http.Client{}).Do(req); err != nil || res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("forged cookie: %v", err)
	}
	// Too many failures from one address: 429, even with the right password.
	for range 8 {
		do(t, "POST", srv.URL+"/api/v1/auth/login", map[string]string{"email": testEmail, "password": "wrong password!"})
	}
	if res, _ := do(t, "POST", srv.URL+"/api/v1/auth/login", map[string]string{"email": testEmail, "password": testPassword}); res.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("rate limit: %d", res.StatusCode)
	}
}

var testCV = map[string]any{
	"name": "Ada Lovelace", "phone": "+44 1234", "email": "ada@example.com",
	"links":        []map[string]string{{"label": "GitHub", "url": "https://github.com/ada"}},
	"skills":       []map[string]any{{"name": "Languages", "items": []string{"Go", "  ", "TypeScript"}}},
	"experience":   []map[string]any{{"title": "Engineer", "company": "Analytical Engines", "period": "1843 – Present", "points": []string{"Wrote the first program.", ""}}},
	"projects":     []map[string]any{{"name": "Notes", "link": "https://example.com/notes", "points": []string{"Annotated a paper."}}},
	"education":    []map[string]any{{"school": "Home", "degree": "Mathematics", "period": "1830s"}},
	"achievements": []map[string]any{{"title": "First programmer"}},
}

func TestResumeDraftPDFAndPublish(t *testing.T) {
	srv, _ := newServer(t)

	if res, body := do(t, "PUT", srv.URL+"/api/v1/admin/resume", map[string]any{"name": "", "email": "x"}); res.StatusCode != 422 {
		t.Fatalf("invalid CV: %d %v", res.StatusCode, body)
	}
	res, st := do(t, "PUT", srv.URL+"/api/v1/admin/resume", testCV)
	if res.StatusCode != 200 || st["unpublished"] != true {
		t.Fatalf("save: %d %v", res.StatusCode, st)
	}
	// Blank list entries are dropped on save.
	if pts := st["draft"].(map[string]any)["experience"].([]any)[0].(map[string]any)["points"].([]any); len(pts) != 1 {
		t.Fatalf("points not cleaned: %v", pts)
	}

	// The draft renders as a PDF.
	r, err := http.Post(srv.URL+"/api/v1/admin/resume/pdf", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	pdfBytes, _ := io.ReadAll(r.Body)
	r.Body.Close()
	if r.StatusCode != 200 || !strings.HasPrefix(string(pdfBytes), "%PDF") {
		t.Fatalf("pdf: %d", r.StatusCode)
	}

	// Before publishing there is no public PDF.
	if r, _ := http.Get(srv.URL + "/api/v1/resume.pdf"); r.StatusCode != 404 {
		t.Fatalf("public pdf before publish: %d", r.StatusCode)
	}
	if res, body := do(t, "POST", srv.URL+"/api/v1/admin/resume/publish", nil); res.StatusCode != 200 || body["resume"] == nil {
		t.Fatalf("publish: %d %v", res.StatusCode, body)
	}
	if r, _ := http.Get(srv.URL + "/api/v1/resume.pdf"); r.StatusCode != 200 || r.Header.Get("Content-Type") != "application/pdf" {
		t.Fatalf("public pdf: %d", r.StatusCode)
	}
	if _, st := do(t, "GET", srv.URL+"/api/v1/admin/resume", nil); st["unpublished"] != false || st["publishedAt"] == nil {
		t.Fatalf("state after publish: %v", st)
	}
	// Without an OpenAI key, tailoring says it is off.
	if res, _ := do(t, "POST", srv.URL+"/api/v1/admin/resume/tailor", map[string]any{"jobDescription": strings.Repeat("Go engineer. ", 20)}); res.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("tailor without key: %d", res.StatusCode)
	}
}
