package store

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestPostgresSubmissionUsernameFiltersAndDetail(t *testing.T) {
	pg := setupIsolatedPostgresStore(t)
	ctx := context.Background()
	problem, err := pg.GetProblem(ctx, "a-plus-b")
	if err != nil {
		t.Fatalf("GetProblem: %v", err)
	}
	invitation, err := pg.CreateInvitation(ctx, CreateInvitationParams{Code: "SUBMITUSER1", MaxUses: 1})
	if err != nil {
		t.Fatalf("CreateInvitation: %v", err)
	}
	student, err := pg.RegisterUser(ctx, RegisterUserParams{
		InviteCode:   invitation.Code,
		Username:     "student_sub",
		DisplayName:  "Submission Student",
		PasswordHash: "hash",
	})
	if err != nil {
		t.Fatalf("RegisterUser: %v", err)
	}
	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	create := func(userID uuid.UUID) Submission {
		t.Helper()
		submission, err := pg.CreateSubmissionForUser(ctx, CreateSubmissionForUserParams{
			ProblemID:   problem.ID,
			Language:    "cpp20",
			SourceCode:  "int main(){return 0;}",
			UserID:      userID,
			MaxInFlight: 10,
			DailyQuota:  100,
		})
		if err != nil {
			t.Fatalf("CreateSubmissionForUser(%s): %v", userID, err)
		}
		wantUsername := "admin"
		if userID == student.ID {
			wantUsername = student.Username
		}
		if submission.Username != wantUsername {
			t.Fatalf("created submission username = %q, want %q", submission.Username, wantUsername)
		}
		return submission
	}
	adminSubmission := create(adminID)
	studentSubmission := create(student.ID)

	unfiltered, err := pg.ListAllSubmissions(ctx, ListSubmissionsParams{Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListAllSubmissions unfiltered: %v", err)
	}
	if unfiltered.Total != 2 || len(unfiltered.Items) != 2 {
		t.Fatalf("unfiltered = %+v, want two submissions", unfiltered)
	}
	for _, item := range unfiltered.Items {
		want := "admin"
		if item.ID == studentSubmission.ID {
			want = student.Username
		}
		if item.Username != want {
			t.Errorf("submission %s username = %q, want %q", item.ID, item.Username, want)
		}
	}

	allStudent, err := pg.ListAllSubmissions(ctx, ListSubmissionsParams{Username: student.Username, Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListAllSubmissions student: %v", err)
	}
	if allStudent.Total != 1 || len(allStudent.Items) != 1 || allStudent.Items[0].ID != studentSubmission.ID || allStudent.Items[0].Username != student.Username {
		t.Fatalf("all-student = %+v, want only student submission", allStudent)
	}
	allAdmin, err := pg.ListAllSubmissions(ctx, ListSubmissionsParams{Username: "admin", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListAllSubmissions admin: %v", err)
	}
	if allAdmin.Total != 1 || len(allAdmin.Items) != 1 || allAdmin.Items[0].ID != adminSubmission.ID || allAdmin.Items[0].Username != "admin" {
		t.Fatalf("all-admin = %+v, want only admin submission", allAdmin)
	}

	mineOther, err := pg.ListSubmissionsForUser(ctx, ListSubmissionsForUserParams{UserID: student.ID, Username: "admin", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListSubmissionsForUser other username: %v", err)
	}
	if mineOther.Total != 0 || len(mineOther.Items) != 0 {
		t.Fatalf("owner scope leaked another user's submissions: %+v", mineOther)
	}
	mineOwn, err := pg.ListSubmissionsForUser(ctx, ListSubmissionsForUserParams{UserID: student.ID, Username: student.Username, Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListSubmissionsForUser own username: %v", err)
	}
	if mineOwn.Total != 1 || len(mineOwn.Items) != 1 || mineOwn.Items[0].Username != student.Username {
		t.Fatalf("own-scope = %+v, want student submission", mineOwn)
	}

	recent, err := pg.ListRecentSubmissionsForUser(ctx, student.ID, 10, "")
	if err != nil {
		t.Fatalf("ListRecentSubmissionsForUser: %v", err)
	}
	if len(recent) != 1 || recent[0].Username != student.Username {
		t.Fatalf("recent = %+v, want student username", recent)
	}
	ownDetail, err := pg.GetSubmissionForUser(ctx, studentSubmission.ID, student.ID)
	if err != nil {
		t.Fatalf("GetSubmissionForUser owner: %v", err)
	}
	if ownDetail.Username != student.Username {
		t.Errorf("owner detail username = %q, want %q", ownDetail.Username, student.Username)
	}
	adminDetail, err := pg.GetSubmissionByID(ctx, studentSubmission.ID)
	if err != nil {
		t.Fatalf("GetSubmissionByID admin: %v", err)
	}
	if adminDetail.Username != student.Username {
		t.Errorf("admin detail username = %q, want %q", adminDetail.Username, student.Username)
	}
	if _, err := pg.GetSubmissionForUser(ctx, studentSubmission.ID, adminID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("non-owner detail err = %v, want ErrNotFound", err)
	}

	const legacySessionHash = "legacy-submit-session"
	if _, err := pg.CreateSession(ctx, CreateSessionParams{
		UserID:    student.ID,
		TokenHash: legacySessionHash,
		ExpiresAt: time.Now().Add(time.Hour),
	}); err != nil {
		t.Fatalf("CreateSession legacy: %v", err)
	}
	legacySubmission, err := pg.CreateSubmission(ctx, CreateSubmissionParams{
		ProblemID:        problem.ID,
		Language:         "cpp20",
		SourceCode:       "int main(){return 0;}",
		SessionTokenHash: legacySessionHash,
	})
	if err != nil {
		t.Fatalf("CreateSubmission legacy: %v", err)
	}
	if legacySubmission.Username != student.Username {
		t.Fatalf("legacy created username = %q, want %q", legacySubmission.Username, student.Username)
	}
	legacyDetail, err := pg.GetSubmission(ctx, legacySubmission.ID, legacySessionHash)
	if err != nil {
		t.Fatalf("GetSubmission legacy: %v", err)
	}
	if legacyDetail.Username != student.Username {
		t.Errorf("legacy detail username = %q, want %q", legacyDetail.Username, student.Username)
	}
	legacyList, err := pg.ListSubmissions(ctx, ListSubmissionsParams{
		SessionTokenHash: legacySessionHash,
		Username:         student.Username,
		Page:             1,
		PageSize:         10,
	})
	if err != nil {
		t.Fatalf("ListSubmissions legacy: %v", err)
	}
	if legacyList.Total != 1 || len(legacyList.Items) != 1 || legacyList.Items[0].Username != student.Username {
		t.Fatalf("legacy list = %+v, want student submission", legacyList)
	}
	legacyOther, err := pg.ListSubmissions(ctx, ListSubmissionsParams{
		SessionTokenHash: legacySessionHash,
		Username:         "admin",
		Page:             1,
		PageSize:         10,
	})
	if err != nil {
		t.Fatalf("ListSubmissions legacy other username: %v", err)
	}
	if legacyOther.Total != 0 || len(legacyOther.Items) != 0 {
		t.Fatalf("legacy list leaked another username: %+v", legacyOther)
	}
	if _, err := pg.CreateSubmission(ctx, CreateSubmissionParams{
		ProblemID:        problem.ID,
		Language:         "cpp20",
		SourceCode:       "int main(){return 0;}",
		SessionTokenHash: "missing-session",
	}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("legacy missing session err = %v, want ErrNotFound", err)
	}

	// problemQuery matches problem code exactly (case-insensitive).
	byCode, err := pg.ListAllSubmissions(ctx, ListSubmissionsParams{ProblemQuery: "p1001", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListAllSubmissions problemQuery code: %v", err)
	}
	if byCode.Total != 3 {
		t.Fatalf("byCode.Total = %d, want 3", byCode.Total)
	}
	byPartial, err := pg.ListSubmissionsForUser(ctx, ListSubmissionsForUserParams{UserID: student.ID, ProblemQuery: "P100", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListSubmissionsForUser problemQuery partial: %v", err)
	}
	if byPartial.Total != 0 {
		t.Fatalf("byPartial.Total = %d, want 0", byPartial.Total)
	}
	byTitle, err := pg.ListSubmissionsForUser(ctx, ListSubmissionsForUserParams{UserID: student.ID, ProblemQuery: "a + b", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListSubmissionsForUser problemQuery title: %v", err)
	}
	if byTitle.Total != 0 {
		t.Fatalf("byTitle.Total = %d, want 0", byTitle.Total)
	}
	byWildcard, err := pg.ListAllSubmissions(ctx, ListSubmissionsParams{ProblemQuery: "%", Page: 1, PageSize: 10})
	if err != nil {
		t.Fatalf("ListAllSubmissions problemQuery wildcard: %v", err)
	}
	if byWildcard.Total != 0 {
		t.Fatalf("wildcard query matched %d rows, want 0", byWildcard.Total)
	}
	legacyByCode, err := pg.ListSubmissions(ctx, ListSubmissionsParams{
		SessionTokenHash: legacySessionHash,
		ProblemQuery:     "P1001",
		Page:             1,
		PageSize:         10,
	})
	if err != nil {
		t.Fatalf("ListSubmissions legacy problemQuery: %v", err)
	}
	if legacyByCode.Total != 1 {
		t.Fatalf("legacyByCode.Total = %d, want 1", legacyByCode.Total)
	}
}
