// Package pdf renders the CV as an A4, single-column, text-based PDF (ATS-friendly: real text,
// standard section names, clickable links).
package pdf

import (
	"bytes"
	_ "embed"
	"fmt"
	"strings"

	"github.com/go-pdf/fpdf"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

// Lato (SIL Open Font License, fonts/OFL.txt).
var (
	//go:embed fonts/Lato-Regular.ttf
	latoRegular []byte
	//go:embed fonts/Lato-Bold.ttf
	latoBold []byte
)

const (
	margin  = 14.0 // mm
	body    = 9.6  // pt
	lineH   = 4.6  // mm
	bulletW = 4.5  // mm of indent for bullet text
)

type rgb struct{ r, g, b int }

var (
	ink    = rgb{28, 28, 30}
	muted  = rgb{95, 99, 104}
	accent = rgb{31, 78, 121}
	rule   = rgb{200, 205, 212}
)

// Renderer renders CVs (usecase.ResumeRenderer).
type Renderer struct{}

// PDF renders r.
func (Renderer) PDF(r *domain.Resume) ([]byte, error) {
	d := &doc{f: fpdf.New("P", "mm", "A4", "")}
	f := d.f
	f.SetMargins(margin, margin, margin)
	f.SetAutoPageBreak(true, margin)
	f.AddUTF8FontFromBytes("lato", "", latoRegular)
	f.AddUTF8FontFromBytes("lato", "B", latoBold)
	f.SetTitle(strings.TrimSpace(r.Name+" — CV"), true)
	f.SetAuthor(r.Name, true)
	f.SetCreator("Portfolio admin", true)
	f.AddPage()
	pw, _ := f.GetPageSize()
	d.width = pw - 2*margin

	d.header(r)
	sections := map[string]func(){
		"summary": func() {
			if s := strings.TrimSpace(r.Summary); s != "" {
				d.section("Summary")
				d.rich(s, "", body, ink)
				f.Ln(lineH)
			}
		},
		"skills": func() {
			if len(r.Skills) > 0 {
				d.section("Skills")
				for _, g := range r.Skills {
					d.labelled(g.Name, strings.Join(g.Items, ", "))
				}
			}
		},
		"experience": func() {
			if len(r.Experience) == 0 {
				return
			}
			d.section("Experience")
			for i, e := range r.Experience {
				if i > 0 {
					f.Ln(1.8)
				}
				d.keep(lineH * 4)
				d.titleRow(e.Title, e.Period)
				org := e.Company
				if e.Location != "" {
					org += " · " + e.Location
				}
				d.font("B", body, muted)
				f.MultiCell(d.width, lineH, org, "", "L", false)
				d.bullets(e.Points)
			}
		},
		"projects": func() {
			if len(r.Projects) == 0 {
				return
			}
			d.section("Projects")
			for i, p := range r.Projects {
				if i > 0 {
					f.Ln(1.8)
				}
				d.keep(lineH * 4)
				d.titleRow(p.Name, "")
				if p.Role != "" || p.Link != "" {
					d.font("", body-0.4, muted)
					if p.Role != "" {
						f.Write(lineH, p.Role)
					}
					if p.Link != "" {
						if p.Role != "" {
							f.Write(lineH, "  ·  ")
						}
						d.link(p.Link, shortURL(p.Link), body-0.4)
					}
					f.Ln(lineH)
				}
				d.bullets(p.Points)
			}
		},
		"education": func() {
			if len(r.Education) == 0 {
				return
			}
			d.section("Education")
			for _, e := range r.Education {
				d.keep(lineH * 2)
				d.titleRow(e.School, e.Period)
				d.font("", body, muted)
				f.MultiCell(d.width, lineH, e.Degree, "", "L", false)
				if e.Details != "" {
					d.rich(e.Details, "", body, ink)
					f.Ln(lineH)
				}
				f.Ln(1)
			}
		},
		"achievements": func() {
			if len(r.Achievements) == 0 {
				return
			}
			d.section("Achievements")
			for _, a := range r.Achievements {
				d.bullet(func() {
					d.font("B", body, ink)
					f.Write(lineH, a.Title)
					if a.Detail != "" {
						d.font("", body, ink)
						f.Write(lineH, " — ")
						d.rich(a.Detail, "", body, ink)
					}
					if a.Link != "" {
						d.font("", body, ink)
						f.Write(lineH, "  ")
						d.link(a.Link, shortURL(a.Link), body-0.4)
					}
					f.Ln(lineH)
				})
			}
		},
	}
	for i, sec := range r.Sections {
		sections[fmt.Sprintf("custom:%d", i)] = func() {
			if strings.TrimSpace(sec.Title) == "" || len(sec.Points) == 0 {
				return
			}
			d.section(sec.Title)
			d.bullets(sec.Points)
		}
	}
	for _, k := range r.SectionOrder() {
		if fn := sections[k]; fn != nil {
			fn()
		}
	}

	var buf bytes.Buffer
	if err := f.Output(&buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

type doc struct {
	f     *fpdf.Fpdf
	width float64
}

func (d *doc) font(style string, size float64, c rgb) {
	d.f.SetFont("lato", style, size)
	d.f.SetTextColor(c.r, c.g, c.b)
}

// keep starts a new page unless h mm fit below.
func (d *doc) keep(h float64) {
	_, ph := d.f.GetPageSize()
	if d.f.GetY()+h > ph-margin {
		d.f.AddPage()
	}
}

func (d *doc) header(r *domain.Resume) {
	f := d.f
	d.font("B", 21, accent)
	f.CellFormat(d.width, 9, r.Name, "", 1, "L", false, 0, "")
	if r.Headline != "" {
		d.font("", 10.5, muted)
		f.MultiCell(d.width, 5, r.Headline, "", "L", false)
	}
	f.Ln(1)
	// Contact line: phone · email · location · links (wraps as text flows).
	sep := func() {
		d.font("", body-0.4, rule)
		f.Write(lineH, "   |   ")
	}
	d.font("", body-0.4, ink)
	first := true
	item := func(fn func()) {
		if !first {
			sep()
		}
		first = false
		fn()
	}
	if r.Phone != "" {
		item(func() { d.font("", body-0.4, ink); f.Write(lineH, r.Phone) })
	}
	if r.Email != "" {
		item(func() { d.link("mailto:"+r.Email, r.Email, body-0.4) })
	}
	if r.Location != "" {
		item(func() { d.font("", body-0.4, ink); f.Write(lineH, r.Location) })
	}
	for _, l := range r.Links {
		item(func() { d.link(l.URL, l.Label, body-0.4) })
	}
	f.Ln(lineH)
}

func (d *doc) link(url, text string, size float64) {
	d.font("", size, accent)
	d.f.WriteLinkString(lineH, text, url)
	d.font("", size, ink)
}

func (d *doc) section(title string) {
	f := d.f
	d.keep(18)
	f.Ln(3.2)
	d.font("B", 11, accent)
	f.CellFormat(d.width, 5.5, strings.ToUpper(title), "", 1, "L", false, 0, "")
	y := f.GetY() + 0.4
	f.SetDrawColor(rule.r, rule.g, rule.b)
	f.SetLineWidth(0.3)
	f.Line(margin, y, margin+d.width, y)
	f.Ln(2)
}

// titleRow: bold title on the left, a date on the right.
func (d *doc) titleRow(title, right string) {
	f := d.f
	rw := 0.0
	if right != "" {
		d.font("", body, muted)
		rw = f.GetStringWidth(right) + 2
	}
	d.font("B", body+0.8, ink)
	y := f.GetY()
	f.MultiCell(d.width-rw, lineH+0.4, title, "", "L", false)
	if right != "" {
		after := f.GetY()
		f.SetXY(margin+d.width-rw, y)
		d.font("", body, muted)
		f.CellFormat(rw, lineH+0.4, right, "", 0, "R", false, 0, "")
		f.SetXY(margin, after)
	}
}

// labelled writes "Label: text" as one flowing paragraph.
func (d *doc) labelled(label, text string) {
	d.bullet(func() {
		if strings.TrimSpace(label) != "" {
			d.font("B", body, ink)
			d.f.Write(lineH, label+": ")
		}
		d.font("", body, ink)
		d.f.Write(lineH, text)
		d.f.Ln(lineH)
	})
}

func (d *doc) bullets(points []string) {
	for _, p := range points {
		d.bullet(func() {
			d.rich(p, "", body, ink)
			d.f.Ln(lineH)
		})
	}
}

// rich writes text with its inline links (clickable, in the accent colour, same font).
func (d *doc) rich(text, style string, size float64, c rgb) {
	for _, sp := range domain.ParseInline(text) {
		if sp.URL == "" {
			d.font(style, size, c)
			d.f.Write(lineH, sp.Text)
			continue
		}
		d.font(style, size, accent)
		d.f.WriteLinkString(lineH, sp.Text, sp.URL)
	}
	d.font(style, size, c)
}

// bullet draws a bullet and runs fn with the left margin indented, so wrapped lines align.
func (d *doc) bullet(fn func()) {
	f := d.f
	d.keep(lineH)
	d.font("", body, muted)
	f.SetX(margin + 0.8)
	f.CellFormat(bulletW-0.8, lineH, "•", "", 0, "L", false, 0, "")
	f.SetLeftMargin(margin + bulletW)
	f.SetX(margin + bulletW)
	fn()
	f.SetLeftMargin(margin)
	f.SetX(margin)
	f.Ln(0.6)
}

func shortURL(u string) string {
	s := strings.TrimPrefix(strings.TrimPrefix(u, "https://"), "http://")
	s = strings.TrimPrefix(s, "www.")
	s = strings.TrimSuffix(s, "/")
	if len(s) > 60 {
		s = s[:57] + "…"
	}
	return s
}
