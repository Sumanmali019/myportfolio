package openai

import (
	"context"
	"regexp"
	"strings"

	"github.com/sumanm/portfolio-admin/internal/usecase"
)

const bulletSystem = `You write CV bullet points for a software engineer. You get rough notes about one thing they did (often keywords joined with "+", in any case, with typos) and where it goes on the CV.

Write 3 alternative bullets, each one sentence of 15–30 words:
- Start with a strong past-tense action verb (Built, Designed, Implemented, Led, Automated…). Fix typos and casing (e.g. "WEBSOCKETS" → "WebSockets", "FIREBASE MESSING" → "Firebase Cloud Messaging").
- Use ONLY what the notes and context say. Never invent numbers, percentages, user counts, team sizes, company names or technologies. If the notes have no result, describe the purpose or effect in words instead of a metric.
- Keep any Markdown link from the notes, like [QOMIX](https://…), exactly as written.
- No bold, italics, quotes or emojis: plain sentences, each ending with a full stop.
- Make the 3 options differ: one focused on what was built, one on the technical approach, one on the outcome for users or the team.
- Don't repeat what the other bullets of the same entry already say.`

var bulletSchema = obj(map[string]any{"bullets": strList})

// Bullets turns rough notes into three finished bullet options.
func (t *Tailor) Bullets(ctx context.Context, req usecase.BulletRequest) ([]string, error) {
	if !t.Enabled() {
		return nil, usecase.ErrTailorDisabled
	}
	var b strings.Builder
	b.WriteString("WHERE IT GOES: ")
	switch req.Section {
	case "experience":
		b.WriteString("work experience — role: " + req.Title + ", company: " + req.Organisation)
	case "projects":
		b.WriteString("project: " + req.Title)
		if req.Organisation != "" {
			b.WriteString(", my role: " + req.Organisation)
		}
	default:
		b.WriteString("CV section: " + req.Title)
	}
	if len(req.Others) > 0 {
		b.WriteString("\n\nOTHER BULLETS OF THIS ENTRY (don't repeat them):\n- " + strings.Join(req.Others, "\n- "))
	}
	b.WriteString("\n\nNOTES:\n" + req.Notes)

	var out struct {
		Bullets []string `json:"bullets"`
	}
	if _, err := t.complete(ctx, bulletSystem, b.String(), "cv_bullets", bulletSchema, 0.6, &out); err != nil {
		return nil, err
	}
	return keepNumbers(req.Notes, req.Others, out.Bullets), nil
}

var number = regexp.MustCompile(`\d[\d.,]*\s*%?|\d+\s*[kKmM]\+?`)

// keepNumbers drops suggestions that contain a number the notes and the entry never gave
// (a model making up "by 40%"), and trims whitespace. At least the cleaned list is returned.
func keepNumbers(notes string, others, bullets []string) []string {
	given := map[string]bool{}
	for _, src := range append([]string{notes}, others...) {
		for _, n := range number.FindAllString(src, -1) {
			given[normNum(n)] = true
		}
	}
	var out []string
	for _, s := range bullets {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		ok := true
		for _, n := range number.FindAllString(s, -1) {
			if !given[normNum(n)] {
				ok = false
				break
			}
		}
		if ok {
			out = append(out, s)
		}
	}
	return out
}

func normNum(s string) string {
	return strings.ToLower(strings.NewReplacer(" ", "", ",", "").Replace(strings.TrimRight(s, ".")))
}
