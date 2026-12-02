package openai

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/sumanm/portfolio-admin/internal/usecase"
)

// textKinds: what each kind of description is, where it shows, and how long it is.
var textKinds = map[string]string{
	"app-summary":     "A one-sentence summary of an app (12–25 words): what it is and what it does for its users. It is shown on a small app card on a phone and in a CV list, so it must read well on its own.",
	"app-about":       "A short description of an app (2–3 sentences, 35–60 words): what it is, who it is for, and what the developer built or did on it. It is shown beside the app's screenshots on a monitor.",
	"project-summary": "A summary of a project (1–2 sentences, 15–35 words): what it is and what was built. It is shown in a CV-style list of projects.",
	"profile-intro":   "The hello greeting in the first person (2–3 short sentences, 25–30 words, at most 180 characters), warm and specific, starting with 'I’m' and the name: who they are, what they do, one personal touch. It is shown in a speech bubble on the site's first screen and as its description in Google results.",
	"profile-about":   "An 'about me' paragraph in the first person (3–4 sentences, 50–90 words): role, strengths, how they work. It is shown in the 'more about me' part of a CV page.",
	"cv-summary":      "A professional summary for the top of a CV (2–3 sentences, 40–70 words), in implied first person (no 'I'), e.g. 'Technical Lead with…'.",
}

const textSystem = `You write short texts for a software engineer's portfolio site and CV.

Write 3 alternative versions of the text described below, from the NOTES (the field's current text, often rough) and the CONTEXT (other facts about the same thing).
- Use ONLY facts from the notes and context. Never invent numbers, user counts, percentages, dates, company names, technologies or achievements.
- Fix typos and casing of names (e.g. "FLUTER" → "Flutter").
- Plain text only: no Markdown, quotes, emojis or hashtags. Keep any Markdown link from the notes exactly as written.
- Make the 3 versions differ in angle or tone, each complete and ready to use, and respect the length.`

var textSchema = obj(map[string]any{"options": strList})

// Text writes three versions of one description.


func (t *Tailor) Text(ctx context.Context, req usecase.TextRequest) ([]string, error) {
	if !t.Enabled() {
		return nil, usecase.ErrTailorDisabled
	}
	brief, ok := textKinds[req.Kind]
	if !ok {
		return nil, fmt.Errorf("unknown text kind %q", req.Kind)
	}
	keys := make([]string, 0, len(req.Context))
	for k := range req.Context {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var b strings.Builder
	b.WriteString("WRITE: " + brief + "\n\nCONTEXT:\n")
	var known []string
	for _, k := range keys {
		if v := strings.TrimSpace(req.Context[k]); v != "" {
			b.WriteString("- " + k + ": " + v + "\n")
			known = append(known, v)
		}
	}
	b.WriteString("\nNOTES:\n" + req.Notes)

	var out struct {
		Options []string `json:"options"`
	}
	if _, err := t.complete(ctx, textSystem, b.String(), "texts", textSchema, 0.6, &out); err != nil {
		return nil, err
	}
	return keepNumbers(req.Notes, known, out.Options), nil
}
