package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/sumanm/portfolio-admin/internal/adapter/pdf"
	"github.com/sumanm/portfolio-admin/internal/adapter/repository/jsonfile"
	"github.com/sumanm/portfolio-admin/internal/adapter/storage"
	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/transport/httpapi"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

type fakePublisher struct{ calls int }

func (f *fakePublisher) Enabled() bool                 { return true }
func (f *fakePublisher) Trigger(context.Context) error { f.calls++; return nil }

func newServer(t *testing.T) (*httptest.Server, *fakePublisher) {
	t.Helper()
	dir := t.TempDir()
	s, err := jsonfile.Open(filepath.Join(dir, "db.json"))
	if err != nil {
		t.Fatal(err)
	}
	clock := func() time.Time { return time.Date(2026, 11, 30, 0, 0, 0, 0, time.UTC) }
	n := 0
	ids := func() string { n++; return "id" + string(rune('0'+n)) }
	srv := httptest.NewUnstartedServer(nil)
	blobs := &storage.Local{Dir: filepath.Join(dir, "media"), BaseURL: "http://" + srv.Listener.Addr().String()}
	media := usecase.NewMediaService(blobs, jsonfile.NewCollection[*domain.Media](s, "media"), clock, ids)
	content := &usecase.ContentService{
		Profile:   usecase.NewProfileService(jsonfile.NewCollection[*domain.Profile](s, "profile"), clock),
		Companies: usecase.NewCatalog(jsonfile.NewCollection[*domain.Company](s, "companies"), clock, func() *domain.Company { return &domain.Company{} }),
		Projects:  usecase.NewCatalog(jsonfile.NewCollection[*domain.Project](s, "projects"), clock, func() *domain.Project { return &domain.Project{} }),
		Apps:      usecase.NewCatalog(jsonfile.NewCollection[*domain.App](s, "apps"), clock, func() *domain.App { return &domain.App{} }),
		Animations: usecase.NewAnimationService(
			usecase.NewCatalog(jsonfile.NewCollection[*domain.Animation](s, "animations"), clock, func() *domain.Animation { return &domain.Animation{} }),
			media),
	}
	pub := &fakePublisher{}
	resumes := jsonfile.NewCollection[*domain.Resume](s, "resume")
	content.Resumes = resumes
	publish := usecase.NewPublishService(content, pub, jsonfile.NewCollection[*domain.Publish](s, "publishes"), clock, ids)
	hash, _ := bcrypt.GenerateFromPassword([]byte(testPassword), bcrypt.MinCost)
	srv.Config.Handler = httpapi.NewRouter(httpapi.Services{
		Profile: content.Profile, Companies: content.Companies, Projects: content.Projects,
		Apps: content.Apps, Animations: content.Animations, Media: media, Content: content,
		Publish: publish,
		Resume: usecase.NewResumeService(resumes, jsonfile.NewCollection[*domain.TailoredResume](s, "tailored"),
			pdf.Renderer{}, nil, publish, clock, ids),
		Feedback: usecase.NewFeedbackService(jsonfile.NewCollection[*domain.Feedback](s, "feedback"), clock, ids),
	}, httpapi.Options{
		AdminUI:  fstest.MapFS{"index.html": {Data: []byte("<h1>admin</h1>")}},
		MediaDir: filepath.Join(dir, "media"),
		Auth: httpapi.NewAuthenticator(httpapi.AuthConfig{
			Email: testEmail, PasswordHash: string(hash), Secret: "test-secret",
		}),
	})
	srv.Start()
	t.Cleanup(srv.Close)
	// Every request goes through a client that keeps the session cookie; sign in.
	jar, _ := cookiejar.New(nil)
	http.DefaultClient.Jar = jar
	t.Cleanup(func() { http.DefaultClient.Jar = nil })
	if res, _ := do(t, "POST", srv.URL+"/api/v1/auth/login", map[string]string{"email": testEmail, "password": testPassword}); res.StatusCode != http.StatusOK {
		t.Fatalf("login: %d", res.StatusCode)
	}
	return srv, pub
}

const (
	testEmail    = "admin@example.com"
	testPassword = "correct horse battery staple"
)

func do(t *testing.T, method, url string, body any) (*http.Response, map[string]any) {
	t.Helper()
	var r *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	} else {
		r = bytes.NewReader(nil)
	}
	req, _ := http.NewRequest(method, url, r)
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(res.Body).Decode(&out)
	return res, out
}

var profile = map[string]any{
	"name": "Suman", "headline": "Lead", "city": "Kolkata", "intro": "i", "about": "a", "now": "n",
	"writing": []string{"w"}, "certifications": []string{},
	"education": []map[string]string{{"school": "JU", "course": "BE", "period": "2017", "short": "JU"}},
	"contact":   map[string]string{"email": "a@b.co", "linkedin": "https://linkedin.com/in/x", "github": "https://github.com/x", "resume": "/resume.pdf"},
}

func TestAppLifecycleAndPublish(t *testing.T) {
	srv, pub := newServer(t)
	api := srv.URL + "/api/v1/admin"

	// The bundle needs a profile first.
	if res, _ := do(t, "GET", srv.URL+"/api/v1/content", nil); res.StatusCode != 404 {
		t.Fatalf("content without profile: %d", res.StatusCode)
	}
	if res, body := do(t, "PUT", api+"/profile", profile); res.StatusCode != 200 {
		t.Fatalf("profile: %d %v", res.StatusCode, body)
	}

	app := map[string]any{
		"id": "qomix", "name": "QOMIX", "company": "Cloudcraftz", "scene": "03-kolkata",
		"summary": "Tests", "downloads": 10000, "badge": "10K+ downloads",
		"links": map[string]string{"playStore": "https://play.google.com/store/apps/details?id=q", "appStore": "https://apps.apple.com/app/q"},
	}
	if res, body := do(t, "POST", api+"/apps", app); res.StatusCode != 201 {
		t.Fatalf("create: %d %v", res.StatusCode, body)
	}
	if res, _ := do(t, "POST", api+"/apps", app); res.StatusCode != 409 {
		t.Fatalf("duplicate: %d", res.StatusCode)
	}
	app["links"] = map[string]string{"web": "not-a-url"}
	res, body := do(t, "PUT", api+"/apps/qomix", app)
	if res.StatusCode != 422 || body["fields"].(map[string]any)["links.web"] == nil {
		t.Fatalf("validation: %d %v", res.StatusCode, body)
	}
	app["links"] = map[string]string{"web": "https://qomix.example"}
	app["downloads"] = 20000
	if res, body := do(t, "PUT", api+"/apps/qomix", app); res.StatusCode != 200 || body["downloads"].(float64) != 20000 {
		t.Fatalf("update: %d %v", res.StatusCode, body)
	}

	res, body = do(t, "GET", srv.URL+"/api/v1/content", nil)
	if res.StatusCode != 200 || len(body["apps"].([]any)) != 1 || body["version"] == "" {
		t.Fatalf("bundle: %d %v", res.StatusCode, body)
	}

	res, body = do(t, "POST", api+"/publish", nil)
	if res.StatusCode != 202 || body["status"] != "triggered" || pub.calls != 1 {
		t.Fatalf("publish: %d %v calls=%d", res.StatusCode, body, pub.calls)
	}

	if res, _ := do(t, "DELETE", api+"/apps/qomix", nil); res.StatusCode != 204 {
		t.Fatalf("delete: %d", res.StatusCode)
	}
	if res, _ := do(t, "GET", api+"/apps/qomix", nil); res.StatusCode != 404 {
		t.Fatalf("after delete: %d", res.StatusCode)
	}
}

func upload(t *testing.T, url, name, contentType, data string) (*http.Response, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	h := make(map[string][]string)
	h["Content-Disposition"] = []string{`form-data; name="file"; filename="` + name + `"`}
	h["Content-Type"] = []string{contentType}
	part, _ := w.CreatePart(h)
	_, _ = part.Write([]byte(data))
	_ = w.WriteField("folder", "apps")
	_ = w.Close()
	res, err := http.Post(url, w.FormDataContentType(), &buf)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(res.Body).Decode(&out)
	return res, out
}

func TestMediaAndAnimationUpload(t *testing.T) {
	srv, _ := newServer(t)
	api := srv.URL + "/api/v1/admin"

	res, m := upload(t, api+"/media", "Logo One.png", "image/png", "\x89PNG fake")
	if res.StatusCode != 201 || !strings.Contains(m["path"].(string), "apps/logo-one-") {
		t.Fatalf("upload: %d %v", res.StatusCode, m)
	}
	got, err := http.Get(m["url"].(string))
	if err != nil || got.StatusCode != 200 {
		t.Fatalf("serve upload: %v %v", err, got)
	}
	if res, _ := upload(t, api+"/media", "x.exe", "application/x-msdownload", "MZ"); res.StatusCode != 422 {
		t.Fatalf("bad type: %d", res.StatusCode)
	}

	if res, body := do(t, "POST", api+"/animations", map[string]any{"id": "typing-top-view", "name": "Typing", "wired": true}); res.StatusCode != 201 {
		t.Fatalf("animation: %d %v", res.StatusCode, body)
	}
	if res, _ := upload(t, api+"/animations/typing-top-view/file", "a.json", "application/json", `{"nope":1}`); res.StatusCode != 422 {
		t.Fatalf("non-lottie: %d", res.StatusCode)
	}
	res, a := upload(t, api+"/animations/typing-top-view/file", "a.json", "application/json", `{"fr":30,"ip":0,"op":60,"w":10,"h":10,"layers":[{}]}`)
	if res.StatusCode != 200 || a["file"] == "" || a["info"] == nil {
		t.Fatalf("lottie: %d %v", res.StatusCode, a)
	}
}

func TestProbesAndUI(t *testing.T) {
	srv, _ := newServer(t)
	for _, p := range []string{"/healthz", "/readyz", "/"} {
		res, err := http.Get(srv.URL + p)
		if err != nil || res.StatusCode != 200 {
			t.Fatalf("%s: %v %v", p, err, res)
		}
		if res.Header.Get("X-Request-ID") == "" {
			t.Fatalf("%s: no request id", p)
		}
	}
}
