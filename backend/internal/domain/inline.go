package domain

import (
	"regexp"
	"strings"
)

// CV text can carry inline links written as Markdown: "Shipped [QOMIX](https://…) to 10K users".
// Nothing else is formatted: one font, one style.

// Span is a run of text, a link when URL is set.
type Span struct {
	Text string
	URL  string
}

var inlineLink = regexp.MustCompile(`\[([^\[\]]+)\]\(([^()\s]+)\)`)

// ParseInline splits text into plain and linked spans.
func ParseInline(s string) []Span {
	var out []Span
	last := 0
	for _, m := range inlineLink.FindAllStringSubmatchIndex(s, -1) {
		if m[0] > last {
			out = append(out, Span{Text: s[last:m[0]]})
		}
		out = append(out, Span{Text: s[m[2]:m[3]], URL: s[m[4]:m[5]]})
		last = m[1]
	}
	if last < len(s) {
		out = append(out, Span{Text: s[last:]})
	}
	return out
}

// PlainText drops link markup, keeping the link text.
func PlainText(s string) string {
	return inlineLink.ReplaceAllString(s, "$1")
}

// inlineLinkErrors reports links that are not https://, http:// or mailto:.
func (c checks) inlineLinks(field, s string) {
	for _, sp := range ParseInline(s) {
		if sp.URL == "" {
			continue
		}
		u := strings.ToLower(sp.URL)
		if !strings.HasPrefix(u, "https://") && !strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "mailto:") {
			c.add(field, "links must start with https://, http:// or mailto:")
			return
		}
	}
}
