package testset

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"io"
	"net/url"
	"os"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
)

type testZIPEntry struct {
	name string
	body string
	mode os.FileMode
}

func makeTestZIP(t *testing.T, entries []testZIPEntry) []byte {
	t.Helper()
	var buffer bytes.Buffer
	writer := zip.NewWriter(&buffer)
	for _, entry := range entries {
		header := &zip.FileHeader{Name: entry.name, Method: zip.Deflate}
		if entry.mode != 0 {
			header.SetMode(entry.mode)
		}
		file, err := writer.CreateHeader(header)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := file.Write([]byte(entry.body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return buffer.Bytes()
}

func smallZIPLimits() zipLimits {
	return zipLimits{archiveBytes: 1 << 20, uncompressedBytes: 1024, files: 10}
}

func TestParseZIPPairsAndNormalizesCases(t *testing.T) {
	data := makeTestZIP(t, []testZIPEntry{
		{name: "bundle/", mode: os.ModeDir | 0o755},
		{name: "bundle/02.in", body: "2 3\r\n"},
		{name: "bundle/02.ans", body: "5\r"},
		{name: "bundle/01.in", body: "1 2\r"},
		{name: "bundle/01.out", body: "3\r\n"},
	})
	archive, err := ParseZIP(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("ParseZIP: %v", err)
	}
	if len(archive.Cases) != 2 {
		t.Fatalf("cases = %d, want 2", len(archive.Cases))
	}
	if archive.Cases[0].Ordinal != 1 || archive.Cases[1].Ordinal != 2 {
		t.Fatalf("ordinals = %d, %d", archive.Cases[0].Ordinal, archive.Cases[1].Ordinal)
	}
	if string(archive.Cases[0].Input) != "1 2\n" || string(archive.Cases[1].Output) != "5\n" {
		t.Fatalf("newlines were not normalized: %+v", archive.Cases)
	}
	for _, item := range archive.Cases {
		if item.IsSample {
			t.Fatal("uploaded case must not become a public sample implicitly")
		}
	}
	if digest(archive.Data) != archive.SHA256 {
		t.Fatal("canonical archive digest mismatch")
	}
}

func TestParseZIPRejectsUnsafeOrInvalidEntries(t *testing.T) {
	tests := map[string][]testZIPEntry{
		"traversal":       {{name: "../01.in"}, {name: "01.out"}},
		"absolute":        {{name: "/01.in"}, {name: "01.out"}},
		"windows drive":   {{name: "C:/01.in"}, {name: "01.out"}},
		"backslash":       {{name: `..\01.in`}, {name: "01.out"}},
		"symlink":         {{name: "01.in", mode: os.ModeSymlink | 0o777}, {name: "01.out"}},
		"non regular":     {{name: "01.in", mode: os.ModeNamedPipe | 0o600}, {name: "01.out"}},
		"unexpected file": {{name: "01.in"}, {name: "01.out"}, {name: "README"}},
		"duplicate input": {{name: "01.in"}, {name: "01.in"}, {name: "01.out"}},
		"duplicate stem":  {{name: "a/01.in"}, {name: "b/01.in"}, {name: "01.out"}},
		"out and ans":     {{name: "01.in"}, {name: "01.out"}, {name: "01.ans"}},
		"missing output":  {{name: "01.in"}},
		"missing input":   {{name: "01.out"}},
		"empty stem":      {{name: ".in"}, {name: ".out"}},
		"empty archive":   nil,
	}
	for name, entries := range tests {
		t.Run(name, func(t *testing.T) {
			data := makeTestZIP(t, entries)
			if _, err := ParseZIP(bytes.NewReader(data)); err == nil {
				t.Fatal("ParseZIP succeeded")
			}
		})
	}
}

func TestParseZIPLimits(t *testing.T) {
	if MaxArchiveBytes != 64<<20 || MaxUncompressedBytes != 256<<20 || MaxArchiveFiles != 400 {
		t.Fatalf("unexpected production limits: %d, %d, %d", MaxArchiveBytes, MaxUncompressedBytes, MaxArchiveFiles)
	}
	pair := []testZIPEntry{{name: "01.in", body: "12345"}, {name: "01.out", body: "67890"}}
	t.Run("archive bytes", func(t *testing.T) {
		limits := smallZIPLimits()
		limits.archiveBytes = 4
		if _, err := parseZIP(makeTestZIP(t, pair), limits); err == nil {
			t.Fatal("oversized archive accepted")
		}
	})
	t.Run("entry count", func(t *testing.T) {
		limits := smallZIPLimits()
		limits.files = 1
		if _, err := parseZIP(makeTestZIP(t, pair), limits); err == nil {
			t.Fatal("too many entries accepted")
		}
	})
	t.Run("uncompressed bytes", func(t *testing.T) {
		limits := smallZIPLimits()
		limits.uncompressedBytes = 9
		if _, err := parseZIP(makeTestZIP(t, pair), limits); err == nil {
			t.Fatal("oversized uncompressed content accepted")
		}
	})
}

type failingObjectStore struct {
	objstore.Store
}

func (failingObjectStore) Put(context.Context, objstore.PutInput) error {
	return errors.New("injected upload failure")
}

func TestImportZIPDatabaseLifecycleAndConcurrency(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run ZIP import integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	schema := "zip_import_it_" + hex.EncodeToString(suffix[:])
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

	sqlDB, err := sql.Open("pgx", parsed.String())
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	if err := migrations.Up(sqlDB); err != nil {
		t.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, parsed.String())
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ArchiveLegacy(ctx, pool, objects); err != nil {
		t.Fatalf("ArchiveLegacy: %v", err)
	}
	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	validZIP := makeTestZIP(t, []testZIPEntry{{name: "01.in", body: "1 2\r\n"}, {name: "01.ans", body: "3\r"}})
	var originalActive uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT active_testset_id FROM problems WHERE id = 1`).Scan(&originalActive); err != nil {
		t.Fatal(err)
	}

	result, err := ImportZIP(ctx, pool, objects, ImportParams{
		ProblemID: 1, CreatedBy: adminID, Archive: bytes.NewReader(validZIP),
	})
	if err != nil {
		t.Fatalf("ImportZIP: %v", err)
	}
	if result.VersionNum != 2 || result.CaseCount != 1 || !strings.HasPrefix(result.StorageKey, "uploads/testsets/") {
		t.Fatalf("import result = %+v", result)
	}
	var status, storedHash string
	var active uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT status, archive_sha256,
		(SELECT active_testset_id FROM problems WHERE id = 1) FROM test_sets WHERE id = $1`,
		result.TestSetID).Scan(&status, &storedHash, &active); err != nil {
		t.Fatal(err)
	}
	if status != "READY" || storedHash != result.ArchiveSHA256 || active != originalActive {
		t.Fatalf("stored state = %s, %s, active %s", status, storedHash, active)
	}
	var inputKey string
	if err := pool.QueryRow(ctx, `SELECT input_object_key FROM test_case_manifests WHERE testset_id = $1`,
		result.TestSetID).Scan(&inputKey); err != nil {
		t.Fatal(err)
	}
	reader, err := objects.Get(ctx, inputKey)
	if err != nil {
		t.Fatal(err)
	}
	input, _ := io.ReadAll(reader)
	_ = reader.Close()
	if string(input) != "1 2\n" {
		t.Fatalf("stored input = %q", input)
	}
	archiveReader, err := objects.Get(ctx, result.StorageKey)
	if err != nil {
		t.Fatal(err)
	}
	archiveData, _ := io.ReadAll(archiveReader)
	_ = archiveReader.Close()
	if digest(archiveData) != result.ArchiveSHA256 {
		t.Fatal("stored canonical archive digest mismatch")
	}

	badZIP := makeTestZIP(t, []testZIPEntry{{name: "../02.in"}, {name: "02.out"}})
	if _, err := ImportZIP(ctx, pool, objects, ImportParams{
		ProblemID: 1, CreatedBy: adminID, Archive: bytes.NewReader(badZIP),
	}); err == nil {
		t.Fatal("unsafe import succeeded")
	}
	var setCount int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM test_sets`).Scan(&setCount); err != nil {
		t.Fatal(err)
	}
	if setCount != 9 {
		t.Fatalf("unsafe import created metadata: sets = %d", setCount)
	}

	failed, err := ImportZIP(ctx, pool, failingObjectStore{Store: objects}, ImportParams{
		ProblemID: 1, CreatedBy: adminID, Archive: bytes.NewReader(validZIP),
	})
	if err == nil {
		t.Fatal("import with failing object store succeeded")
	}
	if err := pool.QueryRow(ctx, `SELECT status FROM test_sets WHERE id = $1`, failed.TestSetID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "FAILED" {
		t.Fatalf("failed upload status = %s", status)
	}
	legacyResult, err := ArchiveLegacy(ctx, pool, objects)
	if err != nil {
		t.Fatalf("ArchiveLegacy after upload: %v", err)
	}
	if legacyResult.TestSets != 0 {
		t.Fatalf("legacy archiver processed uploaded sets: %+v", legacyResult)
	}

	results := make([]ImportResult, 2)
	errs := make([]error, 2)
	var wait sync.WaitGroup
	for index := range 2 {
		wait.Add(1)
		go func() {
			defer wait.Done()
			results[index], errs[index] = ImportZIP(ctx, pool, objects, ImportParams{
				ProblemID: 1, CreatedBy: adminID, Archive: bytes.NewReader(validZIP),
			})
		}()
	}
	wait.Wait()
	for _, err := range errs {
		if err != nil {
			t.Fatalf("concurrent ImportZIP: %v", err)
		}
	}
	versions := []int{int(results[0].VersionNum), int(results[1].VersionNum)}
	sort.Ints(versions)
	if versions[0] != 4 || versions[1] != 5 {
		t.Fatalf("concurrent versions = %v, want [4 5]", versions)
	}
}
