package domain

import (
	"reflect"
	"strings"
	"testing"
)

func TestParseInline(t *testing.T) {
	got := ParseInline("Shipped [QOMIX](https://qomix.app) and [mail](mailto:a@b.c).")
	want := []Span{{Text: "Shipped "}, {Text: "QOMIX", URL: "https://qomix.app"}, {Text: " and "}, {Text: "mail", URL: "mailto:a@b.c"}, {Text: "."}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v", got)
	}
	if p := PlainText("See [the PR](https://github.com/x/1) now"); p != "See the PR now" {
		t.Fatal(p)
	}
	if s := ParseInline("no links [here] (or here)"); len(s) != 1 {
		t.Fatalf("false positive: %#v", s)
	}
}

func TestResumeLinksAndOrder(t *testing.T) {
	r := &Resume{
		Name: "A", Phone: "1", Email: "a@b.c",
		Experience: []ResumeRole{{Title: "T", Company: "C", Period: "P", Points: []string{"Built [x](javascript:void)"}}},
		Sections:   []ResumeSection{{Title: "Talks", Points: []string{"Spoke at [GDG](https://gdg.dev)"}}},
		Order:      []string{"custom:0", "experience", "bogus", "experience"},
	}
	err := r.Validate()
	if err == nil || !strings.Contains(err.Error(), "experience[0].points[0]") {
		// the error text lists fields
		ve, _ := err.(*ValidationError)
		if ve == nil || ve.Fields["experience[0].points[0]"] == "" {
			t.Fatalf("unsafe inline link accepted: %v", err)
		}
	}
	want := []string{"custom:0", "experience", "summary", "skills", "projects", "education", "achievements"}
	if got := r.SectionOrder(); !reflect.DeepEqual(got, want) {
		t.Fatalf("order %v", got)
	}
}
