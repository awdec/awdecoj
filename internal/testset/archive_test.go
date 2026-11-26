package testset

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"io"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

func TestBuildArchiveDeterministicAndNormalized(t *testing.T) {
	cases := []Case{{
		Ordinal:  1,
		IsSample: true,
		Input:    "1 2\r\n3\r",
		Output:   "3\r\n",
	}}
	first, err := BuildArchive(cases)
	if err != nil {
		t.Fatal(err)
	}
	second, err := BuildArchive(cases)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(first.Data, second.Data) || first.SHA256 != second.SHA256 {
		t.Fatal("archive is not deterministic")
	}
	reader, err := zip.NewReader(bytes.NewReader(first.Data), int64(len(first.Data)))
	if err != nil {
		t.Fatal(err)
	}
	if len(reader.File) != 2 || reader.File[0].Name != "0001.in" || reader.File[1].Name != "0001.out" {
		t.Fatalf("zip entries = %+v", reader.File)
	}
	input, err := reader.File[0].Open()
	if err != nil {
		t.Fatal(err)
	}
	content, _ := io.ReadAll(input)
	_ = input.Close()
	if string(content) != "1 2\n3\n" {
		t.Fatalf("normalized input = %q", content)
	}
	if first.Cases[0].InputSHA256 != digest(content) {
		t.Fatal("input digest does not match archived content")
	}
}

func TestBuildArchiveRejectsInvalidCases(t *testing.T) {
	for name, cases := range map[string][]Case{
		"empty":     nil,
		"duplicate": {{Ordinal: 1}, {Ordinal: 1}},
		"ordinal":   {{Ordinal: 0}},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := BuildArchive(cases); err == nil {
				t.Fatal("BuildArchive succeeded")
			}
		})
	}
}

func TestLegacyArchiveMigrationAndSubmissionBinding(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run legacy test-set archive integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	schema := "testset_it_" + hex.EncodeToString(suffix[:])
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
	query := parsed.Query()
	query.Set("search_path", schema)
	parsed.RawQuery = query.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("migrate up: %v", err)
	}
	pool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}

	result, err := ArchiveLegacy(ctx, pool, objects)
	if err != nil {
		t.Fatalf("ArchiveLegacy: %v", err)
	}
	if result.TestSets != 8 || result.Cases != 56 {
		t.Fatalf("archive result = %+v, want 8 test sets and 56 cases", result)
	}
	assertArchiveMetadata(t, ctx, pool, objects)

	result, err = ArchiveLegacy(ctx, pool, objects)
	if err != nil {
		t.Fatalf("idempotent ArchiveLegacy: %v", err)
	}
	if result.TestSets != 0 || result.Cases != 0 {
		t.Fatalf("second archive result = %+v, want zero", result)
	}

	if err := migrations.DownTo(sqlDB, 6); err != nil {
		t.Fatalf("rollback to v6: %v", err)
	}
	var legacySubmission uuid.UUID
	if err := pool.QueryRow(ctx, `
		INSERT INTO submissions (problem_id, language, source_code, user_id, session_token_hash, status)
		VALUES (1, 'cpp20', 'int main(){}', '00000000-0000-0000-0000-000000000001', 'legacy', 'PENDING')
		RETURNING id
	`).Scan(&legacySubmission); err != nil {
		t.Fatalf("insert v6 submission: %v", err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatalf("reapply v7: %v", err)
	}
	var boundVersion, boundTestSet, activeVersion, activeTestSet uuid.UUID
	if err := pool.QueryRow(ctx, `
		SELECT s.problem_version_id, s.testset_id, p.active_version_id, p.active_testset_id
		FROM submissions s JOIN problems p ON p.id = s.problem_id WHERE s.id = $1
	`, legacySubmission).Scan(&boundVersion, &boundTestSet, &activeVersion, &activeTestSet); err != nil {
		t.Fatalf("query legacy binding: %v", err)
	}
	if boundVersion != activeVersion || boundTestSet != activeTestSet {
		t.Fatal("legacy submission was not bound to the initial active versions")
	}

	created, err := sqldb.New(pool).CreateSubmissionForUser(ctx, sqldb.CreateSubmissionForUserParams{
		ProblemID:  1,
		Language:   "cpp20",
		SourceCode: "int main(){}",
		UserID:     uuid.MustParse("00000000-0000-0000-0000-000000000001"),
	})
	if err != nil {
		t.Fatalf("CreateSubmission: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		SELECT problem_version_id, testset_id FROM submissions WHERE id = $1
	`, created.ID).Scan(&boundVersion, &boundTestSet); err != nil {
		t.Fatal(err)
	}
	if boundVersion != activeVersion || boundTestSet != activeTestSet {
		t.Fatal("new submission was not bound to active versions")
	}

	if _, err := pool.Exec(ctx, `UPDATE problems SET visibility = 'CONTEST_ONLY' WHERE id = 1`); err != nil {
		t.Fatal(err)
	}
	if _, err := sqldb.New(pool).GetPublishedProblemByID(ctx, 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("non-public problem query err = %v, want pgx.ErrNoRows", err)
	}

	result, err = ArchiveLegacy(ctx, pool, objects)
	if err != nil {
		t.Fatalf("archive after rollback: %v", err)
	}
	if result.TestSets != 8 || result.Cases != 56 {
		t.Fatalf("post-rollback archive result = %+v", result)
	}
}

func assertArchiveMetadata(t *testing.T, ctx context.Context, pool *pgxpool.Pool, objects objstore.Store) {
	t.Helper()
	var readySets, versions, manifests int
	if err := pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM test_sets WHERE status = 'READY'),
		(SELECT count(*) FROM problem_versions),
		(SELECT count(*) FROM test_case_manifests)
	`).Scan(&readySets, &versions, &manifests); err != nil {
		t.Fatal(err)
	}
	if readySets != 8 || versions != 8 || manifests != 56 {
		t.Fatalf("metadata counts = sets %d, versions %d, manifests %d", readySets, versions, manifests)
	}
	rows, err := pool.Query(ctx, `SELECT storage_key, archive_sha256, case_count FROM test_sets ORDER BY problem_id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	sets := 0
	for rows.Next() {
		var key, expectedHash string
		var caseCount int
		if err := rows.Scan(&key, &expectedHash, &caseCount); err != nil {
			t.Fatal(err)
		}
		reader, err := objects.Get(ctx, key)
		if err != nil {
			t.Fatalf("Get(%s): %v", key, err)
		}
		data, err := io.ReadAll(reader)
		_ = reader.Close()
		if err != nil {
			t.Fatal(err)
		}
		if digest(data) != expectedHash {
			t.Fatalf("archive hash mismatch for %s", key)
		}
		archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			t.Fatal(err)
		}
		if len(archive.File) != caseCount*2 {
			t.Fatalf("zip entries = %d, cases = %d", len(archive.File), caseCount)
		}
		sets++
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if sets != 8 {
		t.Fatalf("verified sets = %d", sets)
	}
}

func digest(data []byte) string {
	sum := sha256Sum(data)
	return hex.EncodeToString(sum[:])
}

func sha256Sum(data []byte) [32]byte {
	return sha256.Sum256(data)
}
