package store_test

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
	"github.com/awdec/modern-oj/internal/testset"
)

func TestPostgresAdminProblemLifecycleAndObjectStoreSamples(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL admin problem tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	schema := "admin_prob_it_" + hex.EncodeToString(suffix[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		rootPool.Close()
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schema+" CASCADE")
		rootPool.Close()
	})

	parsed, err := url.Parse(baseURL)
	if err != nil {
		t.Fatal(err)
	}
	q := parsed.Query()
	q.Set("search_path", schema)
	parsed.RawQuery = q.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("migrations.Up: %v", err)
	}

	// Verify DownTo(7) -> Up rollback drill on migration 00008.
	if err := migrations.DownTo(sqlDB, 7); err != nil {
		t.Fatalf("DownTo(7): %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("reapply Up(8): %v", err)
	}

	pgStore, err := store.NewPostgres(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pgStore.Close()

	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	pgStore.SetObjectStore(objects)

	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")

	// 1. Create DRAFT problem (zero rows in test_cases).
	created, err := pgStore.CreateAdminProblem(ctx, store.CreateAdminProblemParams{
		Code:          "P9001",
		Slug:          "zero-sql-problem",
		Title:         "Zero SQL Problem",
		Difficulty:    "easy",
		Tags:          []string{"模拟", "G3测试"},
		StatementMD:   "## v1",
		TimeLimitMs:   1000,
		MemoryLimitMb: 256,
		CreatedBy:     adminID,
	})
	if err != nil {
		t.Fatalf("CreateAdminProblem: %v", err)
	}
	if created.Visibility != "DRAFT" || created.Published || len(created.Versions) != 1 {
		t.Fatalf("unexpected draft: %+v", created)
	}

	// Hidden from public queries while DRAFT.
	if _, err := pgStore.GetProblem(ctx, "zero-sql-problem"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("draft GetProblem err = %v, want ErrNotFound", err)
	}

	// Publish must fail before active READY testset.
	if _, err := pgStore.PublishAdminProblem(ctx, created.ID, "PUBLIC"); !errors.Is(err, store.ErrMissingActiveTestSet) {
		t.Fatalf("publish without testset err = %v, want ErrMissingActiveTestSet", err)
	}

	// 2. Upload ZIP testset with 2 cases; mark ordinal 1 as sample.
	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)
	for name, body := range map[string]string{
		"01.in":  "10 20\r\n",
		"01.out": "30\r\n",
		"02.in":  "hidden-in\n",
		"02.ans": "hidden-out\n",
	} {
		f, _ := zw.Create(name)
		_, _ = f.Write([]byte(body))
	}
	_ = zw.Close()

	uploaded, err := pgStore.UploadAdminProblemTestSetZIP(ctx, created.ID, adminID, bytes.NewReader(zipBuf.Bytes()), []int32{1}, nil)
	if err != nil {
		t.Fatalf("UploadAdminProblemTestSetZIP: %v", err)
	}
	if uploaded.Status != "READY" || uploaded.CaseCount != 2 || !uploaded.Manifests[0].IsSample || uploaded.Manifests[1].IsSample {
		t.Fatalf("unexpected uploaded testset: %+v", uploaded)
	}

	if _, err := pgStore.ActivateAdminProblemTestSet(ctx, created.ID, uploaded.ID, nil, nil); err != nil {
		t.Fatalf("ActivateAdminProblemTestSet: %v", err)
	}

	// 3. Save v2 and publish.
	updated, err := pgStore.UpdateAdminProblem(ctx, store.UpdateAdminProblemParams{
		ID:            created.ID,
		Title:         "Zero SQL Problem v2",
		Difficulty:    "medium",
		Tags:          []string{"G3测试"},
		StatementMD:   "## v2",
		TimeLimitMs:   1500,
		MemoryLimitMb: 512,
		UpdatedBy:     adminID,
	})
	if err != nil {
		t.Fatalf("UpdateAdminProblem: %v", err)
	}
	if len(updated.Versions) != 2 || updated.Versions[0].VersionNum != 2 {
		t.Fatalf("versions = %+v", updated.Versions)
	}

	if _, err := pgStore.PublishAdminProblem(ctx, created.ID, "PUBLIC"); err != nil {
		t.Fatalf("PublishAdminProblem: %v", err)
	}

	// Public GetProblem loads sample 1 from objstore and does NOT leak case 2!
	pub, err := pgStore.GetProblem(ctx, "zero-sql-problem")
	if err != nil {
		t.Fatalf("public GetProblem: %v", err)
	}
	if pub.StatementMD != "## v2" || pub.TimeLimitMs != 1500 || len(pub.Samples) != 1 || pub.Samples[0].Input != "10 20\n" {
		t.Fatalf("unexpected public problem: %+v", pub)
	}

	// 4. Create solution verification and verify sqldb ClaimSolutionVerification & FinishSolutionVerification.
	ver, err := pgStore.CreateSolutionVerification(ctx, store.CreateSolutionVerificationParams{
		ProblemID:   created.ID,
		RequestedBy: adminID,
		Language:    "cpp20",
		SourceCode:  "int main(){return 0;}",
	})
	if err != nil {
		t.Fatalf("CreateSolutionVerification: %v", err)
	}

	scopedPool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer scopedPool.Close()
	queries := sqldb.New(scopedPool)

	claimed, err := queries.ClaimSolutionVerification(ctx, 60)
	if err != nil {
		t.Fatalf("ClaimSolutionVerification: %v", err)
	}
	if claimed.ID != ver.ID || claimed.TestsetID != uploaded.ID || claimed.TimeLimitMs != 1500 {
		t.Fatalf("claimed verification = %+v", claimed)
	}
	timeMs := int32(5)
	memKb := int32(1024)
	envVer := "go-judge-test/cpp20"
	verdictAC := "AC"
	affected, err := queries.FinishSolutionVerification(ctx, sqldb.FinishSolutionVerificationParams{
		ID:              claimed.ID,
		ClaimToken:      claimed.ClaimToken,
		Verdict:         &verdictAC,
		PassedCount:     2,
		TotalCount:      2,
		MaxTimeMs:       &timeMs,
		MaxMemoryKb:     &memKb,
		JudgeEnvVersion: &envVer,
		ResultsJson:     []byte(`[{"ordinal":1,"isSample":true,"verdict":"AC","timeMs":3,"memoryKb":1024},{"ordinal":2,"isSample":false,"verdict":"AC","timeMs":5,"memoryKb":1024}]`),
	})
	if err != nil || affected != 1 {
		t.Fatalf("FinishSolutionVerification = (%d, %v)", affected, err)
	}

	finished, err := pgStore.GetSolutionVerification(ctx, created.ID, ver.ID)
	if err != nil {
		t.Fatal(err)
	}
	if finished.Status != "FINISHED" || finished.Verdict == nil || *finished.Verdict != "AC" || finished.PassedCount != 2 || len(finished.Cases) != 2 {
		t.Fatalf("finished verification = %+v", finished)
	}

	// 5. Tags & inline testset check.
	tags, err := pgStore.ListAdminTags(ctx)
	if err != nil || len(tags) == 0 {
		t.Fatalf("ListAdminTags = (%v, %v)", tags, err)
	}
	if _, err := pgStore.CreateAdminTag(ctx, "全新标签", adminID); err != nil {
		t.Fatalf("CreateAdminTag: %v", err)
	}
	if _, err := pgStore.CreateAdminTag(ctx, "全新标签", adminID); !errors.Is(err, store.ErrTagExists) {
		t.Fatalf("duplicate CreateAdminTag err = %v, want ErrTagExists", err)
	}

	inlineTS, err := pgStore.UploadAdminProblemTestSetCases(ctx, created.ID, adminID, []testset.Case{
		{Ordinal: 1, IsSample: true, Input: "a\n", Output: "a\n"},
	}, nil)
	if err != nil || inlineTS.CaseCount != 1 || !inlineTS.Manifests[0].IsSample {
		t.Fatalf("UploadAdminProblemTestSetCases = (%+v, %v)", inlineTS, err)
	}

	// 6. Archive hides problem from public GetProblem.
	if _, err := pgStore.ArchiveAdminProblem(ctx, created.ID); err != nil {
		t.Fatalf("ArchiveAdminProblem: %v", err)
	}
	if _, err := pgStore.GetProblem(ctx, "zero-sql-problem"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("archived GetProblem err = %v, want ErrNotFound", err)
	}
}
