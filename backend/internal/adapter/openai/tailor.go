// Package openai tailors a CV to a job description with the OpenAI Chat Completions API and a
// strict JSON schema. The model only rewrites wording and picks what to emphasise: titles,
// companies, dates and education are copied from the CV, and skills it was not given are
// dropped, so a tailored CV cannot claim experience the original does not.
package openai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/sumanm/portfolio-admin/internal/domain"
	"github.com/sumanm/portfolio-admin/internal/usecase"
)

// Tailor implements usecase.ResumeTailor.
type Tailor struct {
	APIKey  string
	Model   string
	BaseURL string
	Client  *http.Client
}

// New builds a tailor; without a key it is disabled.
func New(key, model string) *Tailor {
	if model == "" {
		model = "gpt-4.1"
	}
	return &Tailor{APIKey: key, Model: model, BaseURL: "https://api.openai.com/v1", Client: &http.Client{Timeout: 110 * time.Second}}
}

// Enabled reports whether an API key is set.
func (t *Tailor) Enabled() bool { return t != nil && t.APIKey != "" }

const system = `You are an expert technical recruiter and CV writer. You tailor a candidate's CV to one job description.

Hard rules (never break them):
- Use ONLY facts in the CV you are given. Never invent employers, job titles, dates, degrees, projects, metrics, numbers or technologies.
- Keep every number and percentage exactly as written in the CV. Do not add new ones. When you keep or reword a bullet, keep its numbers and percentages in it: quantified results are the strongest evidence.
- You may rephrase, reorder, merge or drop bullet points, and use the job description's vocabulary where the CV truthfully supports it.
- Text may contain Markdown links like [QOMIX](https://…). Keep every link you keep exactly as written (same URL), around the same words. Never add other formatting (no bold, italics or Markdown).
- Skills: list only skills that already appear in the CV. Reorder by relevance to the job, drop irrelevant ones, group them (e.g. "Languages", "Frameworks & Libraries", "Cloud & DevOps", "Tools").

How to tailor:
- Headline: one line, the target role in the job's own words, true to the CV.
- Summary: 2–3 sentences aimed at this job, using only facts from the CV.
- Experience: for every role (by index), 3–5 concise bullets, strongest and most relevant first, each starting with an action verb.
- Projects: choose the 2–4 most relevant projects (by index, most relevant first), 2–4 bullets each.
- Match: an honest 0–100 score of fit, a one-sentence verdict, the job's key requirements the CV covers ("matched") and those it does not show ("missing").
- Changes: 3–6 short notes on what you changed and why.
- Title: "<Role> — <Company>" from the job description (company may be omitted if unknown).`

// output is what the model returns (schema below).
type output struct {
	Title    string       `json:"title"`
	Match    domain.Match `json:"match"`
	Changes  []string     `json:"changes"`
	Headline string       `json:"headline"`
	Summary  string       `json:"summary"`
	Skills   []struct {
		Name  string   `json:"name"`
		Items []string `json:"items"`
	} `json:"skills"`
	Experience []indexed `json:"experience"`
	Projects   []indexed `json:"projects"`
}

type indexed struct {
	Index  int      `json:"index"`
	Points []string `json:"points"`
}

func obj(props map[string]any) map[string]any {
	req := make([]string, 0, len(props))
	for k := range props {
		req = append(req, k)
	}
	return map[string]any{"type": "object", "properties": props, "required": req, "additionalProperties": false}
}

var (
	str     = map[string]any{"type": "string"}
	strList = map[string]any{"type": "array", "items": str}
	idxList = map[string]any{"type": "array", "items": obj(map[string]any{"index": map[string]any{"type": "integer"}, "points": strList})}
	schema  = obj(map[string]any{
		"title": str,
		"match": obj(map[string]any{
			"score": map[string]any{"type": "integer"}, "summary": str, "matched": strList, "missing": strList,
		}),
		"changes":    strList,
		"headline":   str,
		"summary":    str,
		"skills":     map[string]any{"type": "array", "items": obj(map[string]any{"name": str, "items": strList})},
		"experience": idxList,
		"projects":   idxList,
	})
)

// cvForModel is the CV as the model sees it: indexed roles and projects.
func cvForModel(r *domain.Resume) string {
	type role struct {
		Index   int      `json:"index"`
		Title   string   `json:"title"`
		Company string   `json:"company"`
		Period  string   `json:"period"`
		Points  []string `json:"points"`
	}
	type project struct {
		Index  int      `json:"index"`
		Name   string   `json:"name"`
		Role   string   `json:"role,omitempty"`
		Points []string `json:"points"`
	}
	v := struct {
		Headline     string                     `json:"headline,omitempty"`
		Summary      string                     `json:"summary,omitempty"`
		Skills       []domain.SkillGroup        `json:"skills"`
		Experience   []role                     `json:"experience"`
		Projects     []project                  `json:"projects"`
		Education    []domain.ResumeEducation   `json:"education"`
		Achievements []domain.ResumeAchievement `json:"achievements"`
	}{Headline: r.Headline, Summary: r.Summary, Skills: r.Skills, Education: r.Education, Achievements: r.Achievements}
	for i, e := range r.Experience {
		v.Experience = append(v.Experience, role{i, e.Title, e.Company, e.Period, e.Points})
	}
	for i, p := range r.Projects {
		v.Projects = append(v.Projects, project{i, p.Name, p.Role, p.Points})
	}
	b, _ := json.MarshalIndent(v, "", " ")
	return string(b)
}

// Tailor asks the model and merges its answer into a copy of base.
func (t *Tailor) Tailor(ctx context.Context, base *domain.Resume, jd string) (*usecase.Tailoring, error) {
	if !t.Enabled() {
		return nil, usecase.ErrTailorDisabled
	}
	var out output
	user := "JOB DESCRIPTION:\n" + jd + "\n\nCANDIDATE CV (JSON):\n" + cvForModel(base)
	model, err := t.complete(ctx, system, user, "tailored_cv", schema, 0.3, &out)
	if err != nil {
		return nil, err
	}
	return &usecase.Tailoring{
		Title: out.Title, Match: clampMatch(out.Match), Changes: out.Changes,
		Resume: merge(base, &out), Model: model,
	}, nil
}

// complete runs one Chat Completions call with a strict JSON schema and decodes the answer
// into out. It returns the model that answered.
func (t *Tailor) complete(ctx context.Context, sys, user, name string, sch map[string]any, temp float64, out any) (string, error) {
	req := map[string]any{
		"model": t.Model,
		"messages": []map[string]string{
			{"role": "system", "content": sys},
			{"role": "user", "content": user},
		},
		"response_format": map[string]any{
			"type":        "json_schema",
			"json_schema": map[string]any{"name": name, "strict": true, "schema": sch},
		},
	}
	// Reasoning models (gpt-5*, o*) take no temperature.
	if !strings.HasPrefix(t.Model, "gpt-5") && !strings.HasPrefix(t.Model, "o") {
		req["temperature"] = temp
	}
	body, _ := json.Marshal(req)
	hreq, err := http.NewRequestWithContext(ctx, http.MethodPost, t.BaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	hreq.Header.Set("Authorization", "Bearer "+t.APIKey)
	hreq.Header.Set("Content-Type", "application/json")
	res, err := t.Client.Do(hreq)
	if err != nil {
		return "", fmt.Errorf("openai: %w", err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode != http.StatusOK {
		var e struct {
			Error struct{ Message string } `json:"error"`
		}
		_ = json.Unmarshal(raw, &e)
		msg := e.Error.Message
		if msg == "" {
			msg = res.Status
		}
		return "", fmt.Errorf("openai: %s", msg)
	}
	var cc struct {
		Model   string `json:"model"`
		Choices []struct {
			Message struct {
				Content string `json:"content"`
				Refusal string `json:"refusal"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(raw, &cc); err != nil || len(cc.Choices) == 0 {
		return "", errors.New("openai: unexpected response")
	}
	if r := cc.Choices[0].Message.Refusal; r != "" {
		return "", fmt.Errorf("openai refused: %s", r)
	}
	if err := json.Unmarshal([]byte(cc.Choices[0].Message.Content), out); err != nil {
		return "", fmt.Errorf("openai: unreadable answer: %w", err)
	}
	return cc.Model, nil
}

func clampMatch(m domain.Match) domain.Match {
	m.Score = max(0, min(100, m.Score))
	return m
}

// merge applies the model's wording to a copy of base, keeping every fact from base.
func merge(base *domain.Resume, out *output) domain.Resume {
	r := *base
	r.UpdatedAt, r.PublishedAt = time.Time{}, nil
	if s := strings.TrimSpace(out.Headline); s != "" {
		r.Headline = s
	}
	if s := strings.TrimSpace(out.Summary); s != "" {
		r.Summary = s
	}

	// Skills: only ones the CV already shows (listed, or named in its text).
	corpus := strings.ToLower(cvForModel(base))
	known := map[string]string{}
	for _, g := range base.Skills {
		for _, it := range g.Items {
			known[strings.ToLower(it)] = it
		}
	}
	var skills []domain.SkillGroup
	seen := map[string]bool{}
	for _, g := range out.Skills {
		var items []string
		for _, it := range g.Items {
			k := strings.ToLower(strings.TrimSpace(it))
			if k == "" || seen[k] {
				continue
			}
			if orig, ok := known[k]; ok {
				items, seen[k] = append(items, orig), true
			} else if strings.Contains(corpus, k) {
				items, seen[k] = append(items, strings.TrimSpace(it)), true
			}
		}
		if len(items) > 0 {
			skills = append(skills, domain.SkillGroup{Name: strings.TrimSpace(g.Name), Items: items})
		}
	}
	if len(skills) > 0 {
		r.Skills = skills
	}

	// Experience: every role stays, in its order, with its title, company and dates.
	r.Experience = make([]domain.ResumeRole, len(base.Experience))
	copy(r.Experience, base.Experience)
	for _, e := range out.Experience {
		if e.Index >= 0 && e.Index < len(r.Experience) && len(nonEmpty(e.Points)) > 0 {
			r.Experience[e.Index].Points = nonEmpty(e.Points)
		}
	}

	// Projects: the model's selection and order (by index), each with its own name and link.
	var projects []domain.ResumeProject
	used := map[int]bool{}
	for _, p := range out.Projects {
		if p.Index < 0 || p.Index >= len(base.Projects) || used[p.Index] {
			continue
		}
		used[p.Index] = true
		pr := base.Projects[p.Index]
		if pts := nonEmpty(p.Points); len(pts) > 0 {
			pr.Points = pts
		}
		projects = append(projects, pr)
	}
	if len(projects) > 0 {
		r.Projects = projects
	}
	return r
}

func nonEmpty(items []string) []string {
	var out []string
	for _, s := range items {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}
