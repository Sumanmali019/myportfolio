package openai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

var base = &domain.Resume{
	Name: "Ada", Email: "ada@example.com", Phone: "1",
	Skills: []domain.SkillGroup{{Name: "Languages", Items: []string{"Go", "Dart"}}},
	Experience: []domain.ResumeRole{
		{Title: "Lead", Company: "Neura", Period: "2024 – Present", Points: []string{"Led a team using Flutter."}},
		{Title: "Engineer", Company: "BeWorld", Period: "2023", Points: []string{"Built apps."}},
	},
	Projects: []domain.ResumeProject{
		{Name: "A", Link: "https://a.example", Points: []string{"a"}},
		{Name: "B", Points: []string{"b"}},
	},
}

// The model's answer: tries to add a skill the CV lacks, rename nothing (it cannot), reorder
// projects and rewrite one role.
const answer = `{"title":"Flutter Lead — Acme","match":{"score":140,"summary":"Strong fit","matched":["Go"],"missing":["Kubernetes"]},
"changes":["Led with leadership"],"headline":"Flutter Tech Lead","summary":"Leads Flutter teams.",
"skills":[{"name":"Mobile","items":["Flutter","Kubernetes","dart"]},{"name":"Backend","items":["Go"]}],
"experience":[{"index":1,"points":["Shipped production apps."]},{"index":7,"points":["ghost"]}],
"projects":[{"index":1,"points":["b, tailored"]},{"index":1,"points":["dup"]},{"index":9,"points":["x"]}]}`

func TestTailorKeepsFacts(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer k" {
			t.Errorf("auth header: %q", r.Header.Get("Authorization"))
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"model":   "gpt-test",
			"choices": []map[string]any{{"message": map[string]any{"content": answer}}},
		})
	}))
	defer srv.Close()
	tl := New("k", "gpt-4.1")
	tl.BaseURL = srv.URL

	out, err := tl.Tailor(context.Background(), base, "We need a Flutter lead.")
	if err != nil {
		t.Fatal(err)
	}
	if rf := got["response_format"].(map[string]any); rf["type"] != "json_schema" {
		t.Fatalf("not a strict schema request: %v", rf)
	}
	r := out.Resume
	if out.Match.Score != 100 || out.Title != "Flutter Lead — Acme" || r.Headline != "Flutter Tech Lead" {
		t.Fatalf("match/title/headline: %+v %q %q", out.Match, out.Title, r.Headline)
	}
	// Kubernetes is not in the CV: dropped. Flutter is named in a bullet: kept. "dart" → "Dart".
	var skills []string
	for _, g := range r.Skills {
		skills = append(skills, g.Name+":"+strings.Join(g.Items, ","))
	}
	if s := strings.Join(skills, " | "); s != "Mobile:Flutter,Dart | Backend:Go" {
		t.Fatalf("skills: %s", s)
	}
	// Roles keep their facts and order; only index 1 changed; the unknown index is ignored.
	if len(r.Experience) != 2 || r.Experience[0].Company != "Neura" || r.Experience[0].Points[0] != "Led a team using Flutter." ||
		r.Experience[1].Period != "2023" || r.Experience[1].Points[0] != "Shipped production apps." {
		t.Fatalf("experience: %+v", r.Experience)
	}
	// Projects: the model's selection (B), once, with its own name.
	if len(r.Projects) != 1 || r.Projects[0].Name != "B" || r.Projects[0].Points[0] != "b, tailored" {
		t.Fatalf("projects: %+v", r.Projects)
	}
	// The base CV is untouched.
	if base.Experience[1].Points[0] != "Built apps." || len(base.Projects) != 2 {
		t.Fatal("base CV was modified")
	}
}

func TestTailorReportsAPIErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"message":"Incorrect API key provided"}}`))
	}))
	defer srv.Close()
	tl := New("bad", "")
	tl.BaseURL = srv.URL
	if _, err := tl.Tailor(context.Background(), base, "jd"); err == nil || !strings.Contains(err.Error(), "Incorrect API key") {
		t.Fatalf("error: %v", err)
	}
}
