package domain

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// Entity is anything kept in a catalogue: it has an id, an order and rules.
type Entity interface {
	EntityID() string
	SetEntityID(id string)
	Validate() error
	Touch(now time.Time)
	SortKey() int
	SetPosition(p int)
	MetaPtr() *Meta
}

// Meta is shared bookkeeping for catalogue entities.
type Meta struct {
	// Position orders items in lists (ascending).
	Position  int       `json:"position"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// Touch stamps the entity as changed now (and created, the first time).
func (m *Meta) Touch(now time.Time) {
	if m.CreatedAt.IsZero() {
		m.CreatedAt = now
	}
	m.UpdatedAt = now
}

// SortKey orders entities in lists.
func (m *Meta) SortKey() int { return m.Position }

// SetPosition moves the entity in its list.
func (m *Meta) SetPosition(p int) { m.Position = p }

// MetaPtr gives access to the bookkeeping fields.
func (m *Meta) MetaPtr() *Meta { return m }

/* ------------------------------------------------------------------ profile */

// Education is one school on the timeline.
type Education struct {
	School string `json:"school"`
	Course string `json:"course"`
	Period string `json:"period"`
	Short  string `json:"short,omitempty"`
}

// Contact links shown across the site.
type Contact struct {
	Email    string `json:"email"`
	LinkedIn string `json:"linkedin"`
	GitHub   string `json:"github"`
	// Resume is a site path (e.g. /resume.pdf) or an uploaded file's URL.
	Resume string `json:"resume"`
}

// Profile is who the portfolio is about. There is exactly one.
type Profile struct {
	Name           string      `json:"name"`
	Headline       string      `json:"headline"`
	City           string      `json:"city"`
	Intro          string      `json:"intro"`
	About          string      `json:"about"`
	Status         string      `json:"status,omitempty"`
	Now            string      `json:"now"`
	Writing        []string    `json:"writing"`
	Education      []Education `json:"education"`
	Certifications []string    `json:"certifications"`
	Contact        Contact     `json:"contact"`
	UpdatedAt      time.Time   `json:"updatedAt"`
}

// Validate checks the profile's rules (mirrors src/content/schema.ts).
func (p *Profile) Validate() error {
	c := checks{}
	c.required("name", p.Name)
	c.required("headline", p.Headline)
	c.required("city", p.City)
	c.required("intro", p.Intro)
	c.required("about", p.About)
	c.required("now", p.Now)
	if len(p.Writing) == 0 {
		c.add("writing", "add at least one line")
	}
	c.nonEmptyItems("writing", p.Writing)
	c.nonEmptyItems("certifications", p.Certifications)
	if len(p.Education) == 0 {
		c.add("education", "add at least one school")
	}
	for i, e := range p.Education {
		// Short is optional: the site does not show it.
		for f, v := range map[string]string{"school": e.School, "course": e.Course, "period": e.Period} {
			c.required(fmt.Sprintf("education[%d].%s", i, f), v)
		}
	}
	if !strings.Contains(p.Contact.Email, "@") {
		c.add("contact.email", "must be an email address")
	}
	c.httpsURL("contact.linkedin", p.Contact.LinkedIn, true)
	c.httpsURL("contact.github", p.Contact.GitHub, true)
	c.mediaRef("contact.resume", p.Contact.Resume, true)
	return c.err()
}

/* ------------------------------------------------------------------ companies */

// Company is one job on the experience timeline.
type Company struct {
	ID         string   `json:"id"`
	Company    string   `json:"company"`
	Role       string   `json:"role"`
	Period     string   `json:"period,omitempty"`
	Start      int      `json:"start"`
	Location   string   `json:"location"`
	Apps       []string `json:"apps"`
	Stack      []string `json:"stack"`
	Highlights []string `json:"highlights"`
	Meta
}

func (e *Company) EntityID() string      { return e.ID }
func (e *Company) SetEntityID(id string) { e.ID = id }

// Validate checks the company's rules.
func (e *Company) Validate() error {
	c := checks{}
	c.key("id", e.ID)
	c.required("company", e.Company)
	c.required("role", e.Role)
	// Period is optional: the site does not show it (the CV reads src/content/resume.ts).
	c.required("location", e.Location)
	if e.Start < 2000 || e.Start > 2100 {
		c.add("start", "year between 2000 and 2100")
	}
	c.nonEmptyItems("apps", e.Apps)
	c.nonEmptyItems("stack", e.Stack)
	c.nonEmptyItems("highlights", e.Highlights)
	return c.err()
}

/* ------------------------------------------------------------------ projects */

// Project is a piece of work with a link (a site, a repository, a PR).
type Project struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	URL     string   `json:"url"`
	Summary string   `json:"summary"`
	Stack   []string `json:"stack"`
	Logo    string   `json:"logo,omitempty"`
	Meta
}

func (e *Project) EntityID() string      { return e.ID }
func (e *Project) SetEntityID(id string) { e.ID = id }

// Validate checks the project's rules.
func (e *Project) Validate() error {
	c := checks{}
	c.key("id", e.ID)
	c.required("name", e.Name)
	c.httpsURL("url", e.URL, true)
	c.required("summary", e.Summary)
	if len(e.Stack) == 0 {
		c.add("stack", "add at least one technology")
	}
	c.nonEmptyItems("stack", e.Stack)
	c.mediaRef("logo", e.Logo, false)
	return c.err()
}

/* ------------------------------------------------------------------ apps */

// AppLinks are where an app is live. Primary is the one the site's shelf links to.
type AppLinks struct {
	PlayStore string `json:"playStore,omitempty"`
	AppStore  string `json:"appStore,omitempty"`
	Web       string `json:"web,omitempty"`
	// Primary: "playStore", "appStore" or "web" (default: the first one set, in that order).
	Primary string `json:"primary,omitempty"`
}

// PrimaryURL is the link the site shows first.
func (l AppLinks) PrimaryURL() string {
	switch l.Primary {
	case "playStore":
		return l.PlayStore
	case "appStore":
		return l.AppStore
	case "web":
		return l.Web
	}
	for _, u := range []string{l.PlayStore, l.AppStore, l.Web} {
		if u != "" {
			return u
		}
	}
	return ""
}

// Shot is one screenshot on the monitor, with its caption.
type Shot struct {
	URL     string `json:"url"`
	Caption string `json:"caption"`
}

// Store is the Play Store listing shown once a mobile app is live.
type Store struct {
	Title     string `json:"title"`
	Publisher string `json:"publisher"`
	Downloads string `json:"downloads"`
	Rating    string `json:"rating,omitempty"`
	Reviews   string `json:"reviews,omitempty"`
}

// Site is a web app's live site, shown instead of a store listing.
type Site struct {
	URL   string `json:"url"`
	Title string `json:"title"`
}

// Showcase is how an app plays on the desk monitor (screens/app-build.ts).
type Showcase struct {
	Logo        string   `json:"logo"`
	About       string   `json:"about"`
	Stack       []string `json:"stack"`
	Shots       []Shot   `json:"shots"`
	Accent      string   `json:"accent"`
	ShotSeconds float64  `json:"shotSeconds,omitempty"`
	LiveSeconds float64  `json:"liveSeconds,omitempty"`
	Personal    bool     `json:"personal,omitempty"`
	Store       *Store   `json:"store,omitempty"`
	Site        *Site    `json:"site,omitempty"`
}

// App is an app Suman worked on: its links, downloads and how it is shown.
type App struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Company string `json:"company"`
	// Scene is the chapter where it is shown and its downloads join the odometer.
	Scene string `json:"scene"`
	// Downloads is the known install count (feeds the odometer); nil when unknown.
	Downloads *int64    `json:"downloads,omitempty"`
	Badge     string    `json:"badge,omitempty"`
	Summary   string    `json:"summary"`
	Role      string    `json:"role,omitempty"`
	Links     AppLinks  `json:"links"`
	Showcase  *Showcase `json:"showcase,omitempty"`
	Meta
}

func (e *App) EntityID() string      { return e.ID }
func (e *App) SetEntityID(id string) { e.ID = id }

// Validate checks the app's rules.
func (e *App) Validate() error {
	c := checks{}
	c.key("id", e.ID)
	c.required("name", e.Name)
	c.required("company", e.Company)
	c.required("summary", e.Summary)
	if !sceneRe.MatchString(e.Scene) {
		c.add("scene", "a chapter id such as 03-kolkata")
	}
	if e.Downloads != nil && *e.Downloads < 0 {
		c.add("downloads", "must not be negative")
	}
	c.httpsURL("links.playStore", e.Links.PlayStore, false)
	c.httpsURL("links.appStore", e.Links.AppStore, false)
	c.httpsURL("links.web", e.Links.Web, false)
	switch e.Links.Primary {
	case "", "playStore", "appStore", "web":
		if e.Links.Primary != "" && e.Links.PrimaryURL() == "" {
			c.add("links.primary", "that link is empty")
		}
	default:
		c.add("links.primary", "playStore, appStore or web")
	}
	if s := e.Showcase; s != nil {
		c.mediaRef("showcase.logo", s.Logo, true)
		c.required("showcase.about", s.About)
		c.color("showcase.accent", s.Accent)
		c.nonEmptyItems("showcase.stack", s.Stack)
		if len(s.Shots) == 0 {
			c.add("showcase.shots", "add at least one screenshot")
		}
		for i, sh := range s.Shots {
			c.mediaRef(fmt.Sprintf("showcase.shots[%d].url", i), sh.URL, true)
			c.required(fmt.Sprintf("showcase.shots[%d].caption", i), sh.Caption)
		}
		if s.ShotSeconds < 0 || s.LiveSeconds < 0 {
			c.add("showcase.shotSeconds", "must not be negative")
		}
		if s.Store != nil && s.Site != nil {
			c.add("showcase.site", "an app has a store listing or a site, not both")
		}
		if s.Store != nil {
			c.required("showcase.store.title", s.Store.Title)
			c.required("showcase.store.publisher", s.Store.Publisher)
			c.required("showcase.store.downloads", s.Store.Downloads)
		}
		if s.Site != nil {
			c.httpsURL("showcase.site.url", s.Site.URL, true)
			c.required("showcase.site.title", s.Site.Title)
		}
	}
	return c.err()
}

/* ------------------------------------------------------------------ animations */

// LottieInfo is what the backend reads from an uploaded Lottie file.
type LottieInfo struct {
	FrameRate float64 `json:"fr"`
	InPoint   float64 `json:"ip"`
	OutPoint  float64 `json:"op"`
	Width     float64 `json:"w"`
	Height    float64 `json:"h"`
	Layers    int     `json:"layers"`
}

// ParseLottie checks that data is a Lottie animation and returns its basics.
func ParseLottie(data []byte) (LottieInfo, error) {
	var raw struct {
		Fr     float64           `json:"fr"`
		Ip     float64           `json:"ip"`
		Op     float64           `json:"op"`
		W      float64           `json:"w"`
		H      float64           `json:"h"`
		Layers []json.RawMessage `json:"layers"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return LottieInfo{}, &ValidationError{Fields: map[string]string{"file": "not valid JSON"}}
	}
	c := checks{}
	if raw.Fr <= 0 {
		c.add("file", "not a Lottie animation (no frame rate)")
	}
	if raw.Op <= raw.Ip {
		c.add("file", "not a Lottie animation (no frames)")
	}
	if len(raw.Layers) == 0 {
		c.add("file", "not a Lottie animation (no layers)")
	}
	if err := c.err(); err != nil {
		return LottieInfo{}, err
	}
	return LottieInfo{raw.Fr, raw.Ip, raw.Op, raw.W, raw.H, len(raw.Layers)}, nil
}

// Animation is a Lottie animation in a slot the site plays (the slot is the id, matching the
// file name in src/assets/lottie). Built-in slots are wired into scenes; new ones are stored
// for scenes still to be written.
type Animation struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Scene       string `json:"scene,omitempty"`
	Description string `json:"description,omitempty"`
	// File is the uploaded Lottie JSON's URL; empty keeps the animation bundled with the site.
	File string      `json:"file,omitempty"`
	Info *LottieInfo `json:"info,omitempty"`
	// Wired: a scene plays this slot (built-in); false for slots added from the admin.
	Wired bool `json:"wired"`
	Meta
}

func (e *Animation) EntityID() string      { return e.ID }
func (e *Animation) SetEntityID(id string) { e.ID = id }

// Validate checks the animation's rules.
func (e *Animation) Validate() error {
	c := checks{}
	c.key("id", e.ID)
	c.required("name", e.Name)
	if e.Scene != "" && !sceneRe.MatchString(e.Scene) {
		c.add("scene", "a chapter id such as 03-kolkata")
	}
	c.mediaRef("file", e.File, false)
	return c.err()
}

/* ------------------------------------------------------------------ media & publishing */

// Media is an uploaded file (logo, screenshot, Lottie, résumé).
type Media struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Path        string    `json:"path"`
	URL         string    `json:"url"`
	ContentType string    `json:"contentType"`
	Size        int64     `json:"size"`
	CreatedAt   time.Time `json:"createdAt"`
}

// PublishStatus is how a publish went.
type PublishStatus string

const (
	PublishTriggered PublishStatus = "triggered"
	PublishSkipped   PublishStatus = "skipped"
	PublishFailed    PublishStatus = "failed"
)

// Publish records one "go live": the site rebuild it triggered.
type Publish struct {
	ID      string        `json:"id"`
	At      time.Time     `json:"at"`
	Status  PublishStatus `json:"status"`
	Message string        `json:"message,omitempty"`
}

// Bundle is everything the site needs at build time, in one document.
type Bundle struct {
	Version    string       `json:"version"`
	Profile    *Profile     `json:"profile"`
	Companies  []*Company   `json:"companies"`
	Projects   []*Project   `json:"projects"`
	Apps       []*App       `json:"apps"`
	Animations []*Animation `json:"animations"`
	// Resume is the published CV (absent before the first publish).
	Resume *Resume `json:"resume,omitempty"`
}
