package domain

import (
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"
)

// Limits on what a visitor can send with the site's feedback form.
const (
	FeedbackMessageMax = 2000
	FeedbackNameMax    = 80
	FeedbackEmailMax   = 254
)

// Feedback is one note a visitor left with the form at the end of the journey.
type Feedback struct {
	ID string    `json:"id"`
	At time.Time `json:"at"`
	// Rating is 1–5 stars; 0 when they didn't rate.
	Rating int `json:"rating,omitempty"`
	// Message may be empty when they only rated.
	Message string `json:"message,omitempty"`
	// Name and Email are optional (Email: if they'd like a reply).
	Name  string `json:"name,omitempty"`
	Email string `json:"email,omitempty"`
	// Page is where on the site they sent it from.
	Page string `json:"page,omitempty"`
}

// Normalize trims what the visitor typed.
func (f *Feedback) Normalize() {
	f.Message = strings.TrimSpace(f.Message)
	f.Name = strings.TrimSpace(f.Name)
	f.Email = strings.TrimSpace(f.Email)
	f.Page = strings.TrimSpace(f.Page)
	if len(f.Page) > 200 {
		f.Page = f.Page[:200]
	}
}

// Validate checks the form's fields.
func (f *Feedback) Validate() error {
	fields := map[string]string{}
	// A star rating alone is enough; without one they must write something.
	rated := f.Rating >= 1 && f.Rating <= 5
	switch n := utf8.RuneCountInString(f.Message); {
	case n == 0 && !rated:
		fields["message"] = "pick a star or write a few words"
	case n > FeedbackMessageMax:
		fields["message"] = "keep it under 2000 characters"
	}
	if f.Rating < 0 || f.Rating > 5 {
		fields["rating"] = "pick 1 to 5 stars"
	}
	if utf8.RuneCountInString(f.Name) > FeedbackNameMax {
		fields["name"] = "that name is too long"
	}
	if f.Email != "" {
		if a, err := mail.ParseAddress(f.Email); err != nil || a.Address != f.Email || len(f.Email) > FeedbackEmailMax {
			fields["email"] = "that doesn't look like an email address"
		}
	}
	if len(fields) > 0 {
		return &ValidationError{Fields: fields}
	}
	return nil
}
