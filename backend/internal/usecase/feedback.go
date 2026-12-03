package usecase

import (
	"context"
	"sort"

	"github.com/sumanm/portfolio-admin/internal/domain"
)

// FeedbackService keeps the notes visitors send with the site's feedback form.
type FeedbackService struct {
	repo  Repository[*domain.Feedback]
	clock Clock
	ids   IDGen
}

// NewFeedbackService builds the feedback service.
func NewFeedbackService(repo Repository[*domain.Feedback], clock Clock, ids IDGen) *FeedbackService {
	return &FeedbackService{repo: repo, clock: clock, ids: ids}
}

// Submit validates and stores one visitor's feedback.
func (s *FeedbackService) Submit(ctx context.Context, f *domain.Feedback) (*domain.Feedback, error) {
	f.Normalize()
	if err := f.Validate(); err != nil {
		return nil, err
	}
	f.ID, f.At = s.ids(), s.clock()
	if err := s.repo.Save(ctx, f.ID, f); err != nil {
		return nil, err
	}
	return f, nil
}

// List returns all feedback, newest first.
func (s *FeedbackService) List(ctx context.Context) ([]*domain.Feedback, error) {
	items, err := s.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	sort.Slice(items, func(i, j int) bool { return items[i].At.After(items[j].At) })
	return items, nil
}

// Delete removes one piece of feedback.
func (s *FeedbackService) Delete(ctx context.Context, id string) error {
	if _, err := s.repo.Get(ctx, id); err != nil {
		return err
	}
	return s.repo.Delete(ctx, id)
}
