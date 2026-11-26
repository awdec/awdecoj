package httpserver

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func (f *fakeStore) GetUserByUsername(_ context.Context, _ string) (store.User, error) {
	return store.User{}, store.ErrNotFound
}

func (f *fakeStore) GetUserByID(_ context.Context, id uuid.UUID) (store.User, error) {
	if id == testUser.ID {
		return testUser, nil
	}
	return store.User{}, store.ErrNotFound
}

func (f *fakeStore) GetUserByEmail(_ context.Context, _ string) (store.User, error) {
	return store.User{}, store.ErrNotFound
}

func (f *fakeStore) RegisterUser(_ context.Context, _ store.RegisterUserParams) (store.User, error) {
	return store.User{}, store.ErrInvitationUnavailable
}

func (f *fakeStore) AdminUpdateUser(_ context.Context, _ store.AdminUpdateUserParams) (store.User, error) {
	return store.User{}, store.ErrNotFound
}

func (f *fakeStore) UpdateUserProfile(_ context.Context, _ store.UpdateUserProfileParams) (store.User, error) {
	return store.User{}, nil
}

func (f *fakeStore) ListUsers(_ context.Context, _, _ int) ([]store.User, int, error) {
	return nil, 0, nil
}

func (f *fakeStore) CreateSession(_ context.Context, _ store.CreateSessionParams) (store.Session, error) {
	return store.Session{}, nil
}

func (f *fakeStore) GetSessionByTokenHash(_ context.Context, hash string) (store.Session, error) {
	return store.Session{
		ID:        uuid.MustParse("00000000-0000-0000-0000-000000000003"),
		UserID:    testUser.ID,
		TokenHash: hash,
		ExpiresAt: time.Now().Add(time.Hour),
	}, nil
}

func (f *fakeStore) RevokeSession(_ context.Context, _ uuid.UUID) error {
	return nil
}

func (f *fakeStore) ExtendSession(_ context.Context, _ uuid.UUID, _ time.Time) error {
	return nil
}

func (f *fakeStore) RevokeOtherSessions(_ context.Context, _, _ uuid.UUID) error {
	return nil
}

func (f *fakeStore) GetInvitationByCode(_ context.Context, _ string) (store.InvitationCode, error) {
	return store.InvitationCode{}, store.ErrNotFound
}

func (f *fakeStore) GetInvitationByID(_ context.Context, _ uuid.UUID) (store.InvitationCode, error) {
	return store.InvitationCode{}, store.ErrNotFound
}

func (f *fakeStore) CreateInvitation(_ context.Context, _ store.CreateInvitationParams) (store.InvitationCode, error) {
	return store.InvitationCode{}, nil
}

func (f *fakeStore) UpdateInvitation(_ context.Context, _ store.UpdateInvitationParams) (store.InvitationCode, error) {
	return store.InvitationCode{}, nil
}

func (f *fakeStore) ListInvitations(_ context.Context, _, _ int) ([]store.InvitationCode, int, error) {
	return nil, 0, nil
}

func (f *fakeStore) CreateAuditLog(_ context.Context, _ store.CreateAuditLogParams) error {
	return nil
}

func (f *fakeStore) GetUserProfileStats(_ context.Context, _ uuid.UUID) (store.UserProfileStats, error) {
	return store.UserProfileStats{}, nil
}

func (f *fakeStore) ListUserLanguageStats(_ context.Context, _ uuid.UUID) ([]store.UserLanguageStat, error) {
	return nil, nil
}

func (f *fakeStore) ListUserHeatmap(_ context.Context, _ uuid.UUID) ([]store.UserHeatmapPoint, error) {
	return nil, nil
}

func (f *fakeStore) ListRecentSubmissionsForUser(_ context.Context, _ uuid.UUID, _ int) ([]store.SubmissionListItem, error) {
	return nil, nil
}

func (f *fakeStore) ListSubmissionsForUser(_ context.Context, params store.ListSubmissionsForUserParams) (store.ListSubmissionsResult, error) {
	f.listSubmissionsForUserParams = params
	return f.submissionsList, f.submissionsErr
}

func (f *fakeStore) GetSubmissionForUser(_ context.Context, id, userID uuid.UUID) (store.Submission, error) {
	f.getSubmissionForUserID = id
	f.getSubmissionForUserUserID = userID
	return f.submission, f.submissionErr
}

func (f *fakeStore) ListAllSubmissions(_ context.Context, params store.ListSubmissionsParams) (store.ListSubmissionsResult, error) {
	f.listSubParams = params
	return f.submissionsList, f.submissionsErr
}

func (f *fakeStore) GetSubmissionByID(_ context.Context, id uuid.UUID) (store.Submission, error) {
	f.submissionID = id
	return f.submission, f.submissionErr
}

func (f *fakeStore) GetSampleRunForUser(_ context.Context, id, userID uuid.UUID) (store.SampleRun, error) {
	f.getSampleRunForUserID = id
	f.getSampleRunForUserUserID = userID
	return f.sampleRun, f.sampleRunErr
}

func (f *fakeStore) CreateSubmissionForUser(_ context.Context, params store.CreateSubmissionForUserParams) (store.Submission, error) {
	f.createSubmissionForUserParams = params
	return f.createdSubmission, f.createErr
}

func (f *fakeStore) CreateSampleRunForUser(_ context.Context, params store.CreateSampleRunForUserParams) (store.SampleRun, error) {
	f.createSampleRunForUserParams = params
	return f.createdSampleRun, f.createSampleErr
}
