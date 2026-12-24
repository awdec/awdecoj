package httpserver

import (
	"context"
	"io"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/testset"
)

func (f *fakeStore) GetUserByUsername(_ context.Context, _ string) (store.User, error) {
	return store.User{}, store.ErrNotFound
}

func (f *fakeStore) GetUserByID(_ context.Context, id uuid.UUID) (store.User, error) {
	if f.actor != nil && id == f.actor.ID {
		return *f.actor, nil
	}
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

func (f *fakeStore) GetUserProfileStats(_ context.Context, _ uuid.UUID, _ string) (store.UserProfileStats, error) {
	return store.UserProfileStats{}, nil
}

func (f *fakeStore) ListUserLanguageStats(_ context.Context, _ uuid.UUID) ([]store.UserLanguageStat, error) {
	return nil, nil
}

func (f *fakeStore) ListUserHeatmap(_ context.Context, _ uuid.UUID) ([]store.UserHeatmapPoint, error) {
	return nil, nil
}

func (f *fakeStore) ListRecentSubmissionsForUser(_ context.Context, _ uuid.UUID, _ int, _ string) ([]store.SubmissionListItem, error) {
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

func (f *fakeStore) ListAdminProblems(_ context.Context, _ store.ListAdminProblemsParams) (store.ListAdminProblemsResult, error) {
	return store.ListAdminProblemsResult{Items: []store.AdminProblemListItem{}}, nil
}

func (f *fakeStore) CreateAdminProblem(_ context.Context, _ store.CreateAdminProblemParams) (store.AdminProblemDetail, error) {
	return store.AdminProblemDetail{}, nil
}

func (f *fakeStore) GetAdminProblem(_ context.Context, _ int64) (store.AdminProblemDetail, error) {
	return store.AdminProblemDetail{}, store.ErrNotFound
}

func (f *fakeStore) UpdateAdminProblem(_ context.Context, _ store.UpdateAdminProblemParams) (store.AdminProblemDetail, error) {
	return store.AdminProblemDetail{}, store.ErrNotFound
}

func (f *fakeStore) PublishAdminProblem(_ context.Context, _ int64, _ string) (store.AdminProblemDetail, error) {
	return store.AdminProblemDetail{}, store.ErrNotFound
}

func (f *fakeStore) ArchiveAdminProblem(_ context.Context, _ int64) (store.AdminProblemDetail, error) {
	return store.AdminProblemDetail{}, store.ErrNotFound
}

func (f *fakeStore) UploadAdminProblemTestSetZIP(_ context.Context, _ int64, _ uuid.UUID, _ io.Reader, _ []int32, _ *store.TestSetCheckerOptions) (store.AdminTestSet, error) {
	return store.AdminTestSet{}, store.ErrNotFound
}

func (f *fakeStore) UploadAdminProblemTestSetCases(_ context.Context, _ int64, _ uuid.UUID, _ []testset.Case, _ *store.TestSetCheckerOptions) (store.AdminTestSet, error) {
	return store.AdminTestSet{}, store.ErrNotFound
}

func (f *fakeStore) ActivateAdminProblemTestSet(_ context.Context, _ int64, _ uuid.UUID, _ *[]int32, _ *store.TestSetCheckerOptions) (store.AdminProblemDetail, error) {
	return store.AdminProblemDetail{}, store.ErrNotFound
}

func (f *fakeStore) CreateSolutionVerification(_ context.Context, _ store.CreateSolutionVerificationParams) (store.SolutionVerification, error) {
	return store.SolutionVerification{}, store.ErrNotFound
}

func (f *fakeStore) GetSolutionVerification(_ context.Context, _ int64, _ uuid.UUID) (store.SolutionVerification, error) {
	return store.SolutionVerification{}, store.ErrNotFound
}

func (f *fakeStore) ListAdminTags(_ context.Context) ([]store.AdminTag, error) {
	return []store.AdminTag{}, nil
}

func (f *fakeStore) CreateAdminTag(_ context.Context, _ string, _ uuid.UUID) (store.AdminTag, error) {
	return store.AdminTag{}, nil
}

func (f *fakeStore) RejudgeSubmission(_ context.Context, _ uuid.UUID) (store.RejudgeSubmissionResult, error) {
	return store.RejudgeSubmissionResult{}, store.ErrNotFound
}

func (f *fakeStore) CancelSubmission(_ context.Context, _ uuid.UUID) (store.CancelSubmissionResult, error) {
	return store.CancelSubmissionResult{}, store.ErrNotFound
}

func (f *fakeStore) ListSubmissionAttempts(_ context.Context, _ uuid.UUID) ([]store.JudgeAttempt, error) {
	return nil, store.ErrNotFound
}

func (f *fakeStore) RejudgeProblem(_ context.Context, _ int64, _ uuid.UUID) (store.RejudgeBatch, error) {
	return store.RejudgeBatch{}, store.ErrNotFound
}

func (f *fakeStore) GetRejudgeBatch(_ context.Context, _ uuid.UUID) (store.RejudgeBatch, error) {
	return store.RejudgeBatch{}, store.ErrNotFound
}

func (f *fakeStore) ListRejudgeBatches(_ context.Context, _, _ int) (store.ListRejudgeBatchesResult, error) {
	return store.ListRejudgeBatchesResult{Items: []store.RejudgeBatch{}}, nil
}

func (f *fakeStore) GetQueueOverviewDB(_ context.Context) (store.QueueOverviewDB, error) {
	return store.QueueOverviewDB{}, nil
}

func (f *fakeStore) GetDailyCheckIn(_ context.Context, _ uuid.UUID, _ string) (store.DailyCheckInStatus, error) {
	return f.checkInStatus, f.checkInErr
}

func (f *fakeStore) CreateDailyCheckIn(_ context.Context, params store.CreateDailyCheckInParams) (store.DailyCheckInStatus, error) {
	f.checkInParams = params
	return f.checkInStatus, f.checkInErr
}

func (f *fakeStore) JudgeActivity(_ context.Context, windowHours int) (store.JudgeActivityStats, error) {
	return store.JudgeActivityStats{WindowHours: windowHours}, nil
}
