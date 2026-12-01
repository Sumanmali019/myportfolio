package domain

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// Resume is the CV: edited as a draft in the admin, published to the site (its CV dialog and
// /resume.pdf), and tailored to job descriptions.
type Resume struct {
	Name     string `json:"name"`
	Headline string `json:"headline,omitempty"`
	Phone    string `json:"phone"`
	Email    string `json:"email"`
	Location string `json:"location,omitempty"`
	// Links: LinkedIn, GitHub, LeetCode… shown in the header.
	Links   []ResumeLink `json:"links"`
	Summary string       `json:"summary,omitempty"`
	// Skills are grouped ("Languages", "Frameworks", "Tools"); one group without a name is a
	// plain list.
	Skills       []SkillGroup        `json:"skills"`
	Experience   []ResumeRole        `json:"experience"`
	Projects     []ResumeProject     `json:"projects"`
	Education    []ResumeEducation   `json:"education"`
	Achievements []ResumeAchievement `json:"achievements"`
	// Sections are your own (e.g. "Certifications", "Publications"): a title and bullets.
	Sections []ResumeSection `json:"sections,omitempty"`
	// Order lists section keys top to bottom: "summary", "skills", "experience", "projects",
	// "education", "achievements", "custom:<index>". Missing keys follow in that default order.
	Order     []string  `json:"order,omitempty"`
	UpdatedAt time.Time `json:"updatedAt"`
	// PublishedAt is set on the published copy.
	PublishedAt *time.Time `json:"publishedAt,omitempty"`
}

// ResumeLink is a labelled URL.
type ResumeLink struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

// SkillGroup is a named list of skills.
type SkillGroup struct {
	Name  string   `json:"name"`
	Items []string `json:"items"`
}

// ResumeRole is one job.
type ResumeRole struct {
	Title    string   `json:"title"`
	Company  string   `json:"company"`
	Location string   `json:"location,omitempty"`
	Period   string   `json:"period"`
	Points   []string `json:"points"`
}

// ResumeProject is one project.
type ResumeProject struct {
	Name   string   `json:"name"`
	Link   string   `json:"link,omitempty"`
	Role   string   `json:"role,omitempty"`
	Points []string `json:"points"`
}

// ResumeEducation is one school or course.
type ResumeEducation struct {
	School  string `json:"school"`
	Degree  string `json:"degree"`
	Period  string `json:"period"`
	Details string `json:"details,omitempty"`
}

// ResumeAchievement is an award, certificate or contribution.
type ResumeAchievement struct {
	Title  string `json:"title"`
	Detail string `json:"detail,omitempty"`
	Link   string `json:"link,omitempty"`
}

// ResumeSection is a section of your own.
type ResumeSection struct {
	Title  string   `json:"title"`
	Points []string `json:"points"`
}

// DefaultOrder is the standard section order.
var DefaultOrder = []string{"summary", "skills", "experience", "projects", "education", "achievements"}

// SectionOrder returns every section key in display order: Order first (unknown keys
// dropped), then any missing standard section, then any missing custom section.
func (r *Resume) SectionOrder() []string {
	valid := map[string]bool{}
	all := append([]string{}, DefaultOrder...)
	for i := range r.Sections {
		all = append(all, fmt.Sprintf("custom:%d", i))
	}
	for _, k := range all {
		valid[k] = true
	}
	seen := map[string]bool{}
	var out []string
	for _, k := range append(append([]string{}, r.Order...), all...) {
		if valid[k] && !seen[k] {
			seen[k] = true
			out = append(out, k)
		}
	}
	return out
}

// Validate checks what a CV needs before it is saved or published.
func (r *Resume) Validate() error {
	c := checks{}
	c.required("name", r.Name)
	c.required("phone", r.Phone)
	if !strings.Contains(r.Email, "@") {
		c.add("email", "must be an email address")
	}
	for i, l := range r.Links {
		c.required(fmt.Sprintf("links[%d].label", i), l.Label)
		c.httpsURL(fmt.Sprintf("links[%d].url", i), l.URL, true)
	}
	for i, g := range r.Skills {
		if len(g.Items) == 0 {
			c.add(fmt.Sprintf("skills[%d].items", i), "add at least one skill")
		}
		c.nonEmptyItems(fmt.Sprintf("skills[%d].items", i), g.Items)
	}
	for i, e := range r.Experience {
		p := fmt.Sprintf("experience[%d].", i)
		c.required(p+"title", e.Title)
		c.required(p+"company", e.Company)
		c.required(p+"period", e.Period)
		c.nonEmptyItems(p+"points", e.Points)
	}
	for i, pr := range r.Projects {
		p := fmt.Sprintf("projects[%d].", i)
		c.required(p+"name", pr.Name)
		c.httpsURL(p+"link", pr.Link, false)
		c.nonEmptyItems(p+"points", pr.Points)
	}
	for i, e := range r.Education {
		p := fmt.Sprintf("education[%d].", i)
		c.required(p+"school", e.School)
		c.required(p+"degree", e.Degree)
	}
	for i, a := range r.Achievements {
		p := fmt.Sprintf("achievements[%d].", i)
		c.required(p+"title", a.Title)
		c.httpsURL(p+"link", a.Link, false)
		c.inlineLinks(p+"detail", a.Detail)
	}
	for i, sec := range r.Sections {
		p := fmt.Sprintf("sections[%d].", i)
		c.required(p+"title", sec.Title)
		c.nonEmptyItems(p+"points", sec.Points)
		for j, pt := range sec.Points {
			c.inlineLinks(fmt.Sprintf("%spoints[%d]", p, j), pt)
		}
	}
	c.inlineLinks("summary", r.Summary)
	for i, e := range r.Experience {
		for j, pt := range e.Points {
			c.inlineLinks(fmt.Sprintf("experience[%d].points[%d]", i, j), pt)
		}
	}
	for i, pr := range r.Projects {
		for j, pt := range pr.Points {
			c.inlineLinks(fmt.Sprintf("projects[%d].points[%d]", i, j), pt)
		}
	}
	return c.err()
}

// SameContent reports whether two CVs say the same thing (ignoring timestamps).
func (r *Resume) SameContent(o *Resume) bool {
	if r == nil || o == nil {
		return r == o
	}
	a, b := *r, *o
	a.UpdatedAt, b.UpdatedAt = time.Time{}, time.Time{}
	a.PublishedAt, b.PublishedAt = nil, nil
	// Compare as JSON, with empty and missing lists alike (stores differ on nil vs []).
	norm := func(v Resume) string {
		j, _ := json.Marshal(v)
		return strings.ReplaceAll(string(j), ":null", ":[]")
	}
	return norm(a) == norm(b)
}

// Match is how well a CV fits a job description.
type Match struct {
	// Score: 0–100.
	Score   int      `json:"score"`
	Summary string   `json:"summary"`
	Matched []string `json:"matched"`
	Missing []string `json:"missing"`
}

// TailoredResume is the CV rewritten for one job description.
type TailoredResume struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	JobDescription string   `json:"jobDescription"`
	Match          Match    `json:"match"`
	Changes        []string `json:"changes"`
	Resume         Resume   `json:"resume"`
	// Base is the CV it was tailored from (to show what changed).
	Base      *Resume   `json:"base,omitempty"`
	Model     string    `json:"model"`
	CreatedAt time.Time `json:"createdAt"`
}
