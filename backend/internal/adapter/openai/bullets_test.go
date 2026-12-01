package openai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/sumanm/portfolio-admin/internal/usecase"
)

func TestBulletsDropInventedNumbers(t *testing.T) {
	var prompt string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct{ Content string } `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		prompt = body.Messages[1].Content
		content, _ := json.Marshal(map[string]any{"bullets": []string{
			"Implemented real-time notifications end to end with WebSockets and Firebase Cloud Messaging.",
			"Built WebSocket and FCM notifications, cutting delivery time by 40%.", // invented
			"  Delivered notifications to 10K users across 2 apps.  ",              // 2 is given, 10K is not
			"Shipped push notifications for both apps in 2 sprints.",               // 2 given
		}})
		_ = json.NewEncoder(w).Encode(map[string]any{"model": "m", "choices": []map[string]any{{"message": map[string]any{"content": string(content)}}}})
	}))
	defer srv.Close()
	tl := New("k", "gpt-4.1")
	tl.BaseURL = srv.URL

	got, err := tl.Bullets(context.Background(), usecase.BulletRequest{
		Notes: "IPLEMNETD + EBSOCKEETS + FIREBASE MESSING + END TO END NOTIFICTIONAS for 2 apps", Section: "projects",
		Title: "Klass Online", Organisation: "Mobile Developer", Others: []string{"Built the chat."},
	})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"Implemented real-time notifications end to end with WebSockets and Firebase Cloud Messaging.",
		"Shipped push notifications for both apps in 2 sprints.",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %q", got)
	}
	for _, s := range []string{"project: Klass Online", "my role: Mobile Developer", "- Built the chat.", "NOTES:\nIPLEMNETD"} {
		if !strings.Contains(prompt, s) {
			t.Fatalf("prompt lacks %q:\n%s", s, prompt)
		}
	}
}
