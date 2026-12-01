package usecase

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

// ResumeRenderer turns a CV into a PDF.
type ResumeRenderer interface {
	PDF(r *domain.Resume) ([]byte, error)
}

// Tailoring is what a model suggests for a CV and a job description.
type Tailoring struct {
	Title   string
	Match   domain.Match
	Changes []string
	Resume  domain.Resume
	Model   string
}

// ResumeTailor rewrites a CV for a job description (an LLM adapter).
type ResumeTailor interface {
	Tailor(ctx context.Context, base *domain.Resume, jobDescription string) (*Tailoring, error)
	Enabled() bool
}

// BulletRequest is rough notes for one CV bullet, with where it goes.
type BulletRequest struct {
	Notes string `json:"notes"`
	// Section: "experience", "projects", "custom"…; Title/Organisation: the role and company,
	// or the project and your role in it.
	Section      string   `json:"section"`
	Title        string   `json:"title"`
	Organisation string   `json:"organisation"`
	Others       []string `json:"others"`
}

// BulletWriter turns notes into finished bullets (the same LLM adapter).
type BulletWriter interface {
	Bullets(ctx context.Context, req BulletRequest) ([]string, error)
}

// TextRequest is one description to write: its kind ("app-summary", "profile-about"…), the
// field's current text (rough notes or a draft), and facts about the same thing.
type TextRequest struct {
	Kind    string            `json:"kind"`
	Notes   string            `json:"notes"`
	Context map[string]string `json:"context"`
}

// TextWriter writes descriptions (the same LLM adapter).
type TextWriter interface {
	Text(ctx context.Context, req TextRequest) ([]string, error)
}

// ErrTailorDisabled: no model is configured (OPENAI_API_KEY).
var ErrTailorDisabled = errors.New("AI tailoring is not configured: set OPENAI_API_KEY")

// Resume ids in their repository.
const (
	ResumeDraftID     = "draft"
	ResumePublishedID = "published"
)

// ResumeService edits, publishes, renders and tailors the CV.
type ResumeService struct {
	repo     Repository[*domain.Resume]
	tailored Repository[*domain.TailoredResume]
	renderer ResumeRenderer
	tailor   ResumeTailor
	publish  *PublishService
	clock    Clock
	ids      IDGen
}

// NewResumeService builds the CV service.
func NewResumeService(repo Repository[*domain.Resume], tailored Repository[*domain.TailoredResume],
	renderer ResumeRenderer, tailor ResumeTailor, publish *PublishService, clock Clock, ids IDGen) *ResumeService {
	return &ResumeService{repo: repo, tailored: tailored, renderer: renderer, tailor: tailor, publish: publish, clock: clock, ids: ids}
}

// ResumeState is the draft and how it relates to what is live.
type ResumeState struct {
	Draft       *domain.Resume `json:"draft"`
	PublishedAt *time.Time     `json:"publishedAt"`
	// Unpublished: the draft differs from the published CV.
	Unpublished bool `json:"unpublished"`
	AIEnabled   bool `json:"aiEnabled"`
}

// State returns the draft (falling back to the published CV) and whether it is published.
func (s *ResumeService) State(ctx context.Context) (*ResumeState, error) {
	pub, err := s.Published(ctx)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, err
	}
	draft, err := s.repo.Get(ctx, ResumeDraftID)
	switch {
	case errors.Is(err, domain.ErrNotFound) && pub != nil:
		d := *pub
		d.PublishedAt = nil
		draft = &d
	case errors.Is(err, domain.ErrNotFound):
		draft = &domain.Resume{}
	case err != nil:
		return nil, err
	}
	st := &ResumeState{Draft: draft, Unpublished: true, AIEnabled: s.tailor != nil && s.tailor.Enabled()}
	if pub != nil {
		st.PublishedAt = pub.PublishedAt
		st.Unpublished = !draft.SameContent(pub)
	}
	return st, nil
}

// Exists reports whether any CV has been saved.
func (s *ResumeService) Exists(ctx context.Context) (bool, error) {
	for _, id := range []string{ResumeDraftID, ResumePublishedID} {
		if _, err := s.repo.Get(ctx, id); err == nil {
			return true, nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return false, err
		}
	}
	return false, nil
}

// SaveDraft validates and stores the draft.
func (s *ResumeService) SaveDraft(ctx context.Context, r *domain.Resume) (*domain.Resume, error) {
	clean(r)
	if err := r.Validate(); err != nil {
		return nil, err
	}
	r.UpdatedAt, r.PublishedAt = s.clock(), nil
	return r, s.repo.Save(ctx, ResumeDraftID, r)
}

// Published returns the live CV (domain.ErrNotFound before the first publish).
func (s *ResumeService) Published(ctx context.Context) (*domain.Resume, error) {
	return s.repo.Get(ctx, ResumePublishedID)
}

// Publish makes the saved draft the live CV and asks the site to rebuild.
func (s *ResumeService) Publish(ctx context.Context) (*domain.Resume, *domain.Publish, error) {
	draft, err := s.repo.Get(ctx, ResumeDraftID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return nil, nil, &domain.ValidationError{Fields: map[string]string{"resume": "save the CV before publishing it"}}
		}
		return nil, nil, err
	}
	if err := draft.Validate(); err != nil {
		return nil, nil, err
	}
	if _, err := s.renderer.PDF(draft); err != nil {
		return nil, nil, fmt.Errorf("render CV: %w", err)
	}
	pub := *draft
	now := s.clock()
	pub.PublishedAt = &now
	if err := s.repo.Save(ctx, ResumePublishedID, &pub); err != nil {
		return nil, nil, err
	}
	rec, err := s.publish.Publish(ctx)
	return &pub, rec, err
}

// Seed stores r as both draft and published CV (first start, from the site's resume).
func (s *ResumeService) Seed(ctx context.Context, r *domain.Resume) error {
	now := s.clock()
	r.UpdatedAt = now
	if err := s.repo.Save(ctx, ResumeDraftID, r); err != nil {
		return err
	}
	pub := *r
	pub.PublishedAt = &now
	return s.repo.Save(ctx, ResumePublishedID, &pub)
}

// PDF renders a CV.
func (s *ResumeService) PDF(r *domain.Resume) ([]byte, error) {
	clean(r)
	return s.renderer.PDF(r)
}

/* ------------------------------------------------------------------ tailoring */

// MaxJobDescription bounds what is sent to the model.
const MaxJobDescription = 20000

// Tailor rewrites base (the draft when nil) for a job description and keeps the result.
func (s *ResumeService) Tailor(ctx context.Context, base *domain.Resume, title, jd string) (*domain.TailoredResume, error) {
	if s.tailor == nil || !s.tailor.Enabled() {
		return nil, ErrTailorDisabled
	}
	jd = strings.TrimSpace(jd)
	switch {
	case len(jd) < 80:
		return nil, &domain.ValidationError{Fields: map[string]string{"jobDescription": "paste the full job description"}}
	case len(jd) > MaxJobDescription:
		return nil, &domain.ValidationError{Fields: map[string]string{"jobDescription": "too long (20,000 characters at most)"}}
	}
	if base == nil {
		st, err := s.State(ctx)
		if err != nil {
			return nil, err
		}
		base = st.Draft
	}
	clean(base)
	if err := base.Validate(); err != nil {
		return nil, err
	}
	t, err := s.tailor.Tailor(ctx, base, jd)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(title) == "" {
		title = t.Title
	}
	out := &domain.TailoredResume{
		ID: s.ids(), Title: strings.TrimSpace(title), JobDescription: jd,
		Match: t.Match, Changes: t.Changes, Resume: t.Resume, Model: t.Model, CreatedAt: s.clock(),
	}
	b := *base
	b.UpdatedAt, b.PublishedAt = time.Time{}, nil
	out.Base = &b
	if out.Title == "" {
		out.Title = "Tailored CV"
	}
	return out, s.tailored.Save(ctx, out.ID, out)
}

// WriteBullet suggests finished bullets for rough notes. Notes must say enough (a few words
// about what was done) for the model to write from them rather than invent.
func (s *ResumeService) WriteBullet(ctx context.Context, req BulletRequest) ([]string, error) {
	w, ok := s.tailor.(BulletWriter)
	if s.tailor == nil || !s.tailor.Enabled() || !ok {
		return nil, ErrTailorDisabled
	}
	req.Notes = strings.TrimSpace(req.Notes)
	if words := strings.Fields(domain.PlainText(req.Notes)); len(words) < 3 || len(req.Notes) < 12 {
		return nil, &domain.ValidationError{Fields: map[string]string{"notes": "add a few words about what you did, the tools, and the result"}}
	}
	if len(req.Notes) > 1500 {
		return nil, &domain.ValidationError{Fields: map[string]string{"notes": "keep notes under 1,500 characters"}}
	}
	if len(req.Others) > 12 {
		req.Others = req.Others[:12]
	}
	return w.Bullets(ctx, req)
}

// WriteText suggests a description from the field's notes and its context. It needs enough to
// write from — six words in all, with a name or three words of notes — so the model writes
// from facts rather than inventing them.
func (s *ResumeService) WriteText(ctx context.Context, req TextRequest) ([]string, error) {
	w, ok := s.tailor.(TextWriter)
	if s.tailor == nil || !s.tailor.Enabled() || !ok {
		return nil, ErrTailorDisabled
	}
	req.Notes = strings.TrimSpace(req.Notes)
	words := len(strings.Fields(domain.PlainText(req.Notes)))
	total := words
	size := len(req.Notes)
	for k, v := range req.Context {
		total += len(strings.Fields(v))
		size += len(k) + len(v)
	}
	switch {
	case size > 6000:
		return nil, &domain.ValidationError{Fields: map[string]string{"notes": "too much text to send (6,000 characters at most)"}}
	case total < 6 || (words < 3 && strings.TrimSpace(req.Context["name"]) == ""):
		return nil, &domain.ValidationError{Fields: map[string]string{"notes": "add a few words (what it is, who it’s for, what you did) or fill in the other fields first"}}
	}
	return w.Text(ctx, req)
}

// TailoredList returns tailored CVs, newest first.
func (s *ResumeService) TailoredList(ctx context.Context) ([]*domain.TailoredResume, error) {
	items, err := s.tailored.List(ctx)
	if err != nil {
		return nil, err
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.After(items[j].CreatedAt) })
	return items, nil
}

// TailoredGet returns one tailored CV.
func (s *ResumeService) TailoredGet(ctx context.Context, id string) (*domain.TailoredResume, error) {
	return s.tailored.Get(ctx, id)
}

// TailoredDelete removes one tailored CV.
func (s *ResumeService) TailoredDelete(ctx context.Context, id string) error {
	if _, err := s.tailored.Get(ctx, id); err != nil {
		return err
	}
	return s.tailored.Delete(ctx, id)
}

// clean trims text and drops empty list entries, so blank rows in the editor don't fail checks.
func clean(r *domain.Resume) {
	trim := func(items []string) []string {
		out := items[:0:0]
		for _, s := range items {
			if s = strings.TrimSpace(s); s != "" {
				out = append(out, s)
			}
		}
		return out
	}
	r.Name, r.Email, r.Phone = strings.TrimSpace(r.Name), strings.TrimSpace(r.Email), strings.TrimSpace(r.Phone)
	for i := range r.Skills {
		r.Skills[i].Items = trim(r.Skills[i].Items)
	}
	for i := range r.Experience {
		r.Experience[i].Points = trim(r.Experience[i].Points)
	}
	for i := range r.Projects {
		r.Projects[i].Points = trim(r.Projects[i].Points)
	}
	for i := range r.Sections {
		r.Sections[i].Title = strings.TrimSpace(r.Sections[i].Title)
		r.Sections[i].Points = trim(r.Sections[i].Points)
	}
	r.Order = r.SectionOrder()
}
