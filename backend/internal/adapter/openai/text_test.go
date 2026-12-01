package openai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/sumanm/portfolio-admin/internal/usecase"
)

func TestTextUsesContextAndDropsInventedNumbers(t *testing.T) {
	var prompt string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct{ Content string } `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		prompt = body.Messages[1].Content
		content, _ := json.Marshal(map[string]any{"options": []string{
			"A comic-reading app for Flutter fans.",
			"A comic app loved by 50K readers.",
			"QOMIX brings 10K+ comics to your phone.",
		}})
		_ = json.NewEncoder(w).Encode(map[string]any{"model": "m", "choices": []map[string]any{{"message": map[string]any{"content": string(content)}}}})
	}))
	defer srv.Close()
	tl := New("k", "gpt-4.1")
	tl.BaseURL = srv.URL

	got, err := tl.Text(context.Background(), usecase.TextRequest{
		Kind: "app-summary", Notes: "comic reading app",
		Context: map[string]string{"name": "QOMIX", "badge": "10K+ downloads", "stack": "Flutter"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || strings.Contains(strings.Join(got, " "), "50K") {
		t.Fatalf("got %q", got)
	}
	for _, s := range []string{"one-sentence summary of an app", "- name: QOMIX", "- stack: Flutter", "NOTES:\ncomic reading app"} {
		if !strings.Contains(prompt, s) {
			t.Fatalf("prompt lacks %q:\n%s", s, prompt)
		}
	}
	if _, err := tl.Text(context.Background(), usecase.TextRequest{Kind: "poem", Notes: "x"}); err == nil {
		t.Fatal("unknown kind accepted")
	}
}
