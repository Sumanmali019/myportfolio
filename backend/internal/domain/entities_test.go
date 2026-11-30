package domain

import (
	"errors"
	"testing"
)

func fields(t *testing.T, err error) map[string]string {
	t.Helper()
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("want ValidationError, got %v", err)
	}
	return ve.Fields
}

func validApp() *App {
	return &App{
		ID: "qomix", Name: "QOMIX", Company: "Cloudcraftz", Scene: "03-kolkata", Summary: "Tests.",
		Links: AppLinks{PlayStore: "https://play.google.com/store/apps/details?id=x"},
	}
}

func TestAppValid(t *testing.T) {
	if err := validApp().Validate(); err != nil {
		t.Fatal(err)
	}
}

func TestAppRules(t *testing.T) {
	a := validApp()
	a.ID = "Bad Id"
	a.Scene = "kolkata"
	a.Links.AppStore = "http://insecure.example"
	a.Links.Primary = "web"
	f := fields(t, a.Validate())
	for _, k := range []string{"id", "scene", "links.appStore", "links.primary"} {
		if f[k] == "" {
			t.Errorf("want error on %s, got %v", k, f)
		}
	}
}

func TestShowcaseNeedsShotsAndOneLiveTarget(t *testing.T) {
	a := validApp()
	a.Showcase = &Showcase{
		Logo: "asset:apps/qomix-logo.webp", About: "x", Accent: "#3f8f8b",
		Store: &Store{Title: "Q", Publisher: "P", Downloads: "10K+"},
		Site:  &Site{URL: "https://q.example", Title: "Q"},
	}
	f := fields(t, a.Validate())
	if f["showcase.shots"] == "" || f["showcase.site"] == "" {
		t.Fatalf("got %v", f)
	}
}

func TestPrimaryURLFallsBackInOrder(t *testing.T) {
	l := AppLinks{AppStore: "https://apps.apple.com/x", Web: "https://x.example"}
	if got := l.PrimaryURL(); got != l.AppStore {
		t.Fatalf("got %q", got)
	}
	l.Primary = "web"
	if got := l.PrimaryURL(); got != l.Web {
		t.Fatalf("got %q", got)
	}
}

func TestParseLottie(t *testing.T) {
	info, err := ParseLottie([]byte(`{"fr":30,"ip":0,"op":90,"w":400,"h":300,"layers":[{},{}]}`))
	if err != nil || info.Layers != 2 || info.OutPoint != 90 {
		t.Fatalf("info %+v err %v", info, err)
	}
	if _, err := ParseLottie([]byte(`{"hello":"world"}`)); err == nil {
		t.Fatal("want error for non-Lottie JSON")
	}
	if _, err := ParseLottie([]byte(`not json`)); err == nil {
		t.Fatal("want error for invalid JSON")
	}
}

func TestProfileRules(t *testing.T) {
	f := fields(t, (&Profile{Contact: Contact{Email: "nope", Resume: "resume.pdf"}}).Validate())
	for _, k := range []string{"name", "contact.email", "contact.linkedin", "contact.resume", "education", "writing"} {
		if f[k] == "" {
			t.Errorf("want error on %s, got %v", k, f)
		}
	}
}
