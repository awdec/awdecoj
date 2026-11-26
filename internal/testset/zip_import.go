package testset

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/awdec/modern-oj/internal/objstore"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

const (
	MaxArchiveBytes      = 64 << 20
	MaxUncompressedBytes = 256 << 20
	MaxArchiveFiles      = 400
)

type zipLimits struct {
	archiveBytes      int64
	uncompressedBytes int64
	files             int
}

var productionZIPLimits = zipLimits{
	archiveBytes: MaxArchiveBytes, uncompressedBytes: MaxUncompressedBytes, files: MaxArchiveFiles,
}

type ImportParams struct {
	ProblemID int64
	CreatedBy uuid.UUID
	Archive   io.Reader
}

type ImportCasesParams struct {
	ProblemID int64
	CreatedBy uuid.UUID
	Cases     []Case
}

type ImportResult struct {
	TestSetID     uuid.UUID
	VersionNum    int32
	CaseCount     int32
	StorageKey    string
	ArchiveSHA256 string
}

type zipCaseParts struct {
	input     []byte
	output    []byte
	hasInput  bool
	hasOutput bool
}

func ParseZIP(reader io.Reader) (Archive, error) {
	if reader == nil {
		return Archive{}, fmt.Errorf("ZIP archive is required")
	}
	data, err := io.ReadAll(io.LimitReader(reader, MaxArchiveBytes+1))
	if err != nil {
		return Archive{}, fmt.Errorf("read ZIP archive: %w", err)
	}
	return parseZIP(data, productionZIPLimits)
}

func parseZIP(data []byte, limits zipLimits) (Archive, error) {
	if int64(len(data)) > limits.archiveBytes {
		return Archive{}, fmt.Errorf("ZIP archive exceeds %d bytes", limits.archiveBytes)
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return Archive{}, fmt.Errorf("open ZIP archive: %w", err)
	}
	if len(reader.File) > limits.files {
		return Archive{}, fmt.Errorf("ZIP archive exceeds %d entries", limits.files)
	}

	groups := make(map[string]*zipCaseParts)
	var totalBytes int64
	for _, entry := range reader.File {
		info := entry.FileInfo()
		if info.Mode()&os.ModeSymlink != 0 {
			return Archive{}, fmt.Errorf("ZIP entry %q is a symbolic link", entry.Name)
		}
		if !info.IsDir() && !info.Mode().IsRegular() {
			return Archive{}, fmt.Errorf("ZIP entry %q is not a regular file", entry.Name)
		}
		if info.IsDir() {
			name := strings.TrimSuffix(entry.Name, "/")
			if err := validateZIPName(name); err != nil {
				return Archive{}, err
			}
			continue
		}
		if err := validateZIPName(entry.Name); err != nil {
			return Archive{}, err
		}
		base := path.Base(entry.Name)
		extension := path.Ext(base)
		if extension != ".in" && extension != ".out" && extension != ".ans" {
			return Archive{}, fmt.Errorf("ZIP entry %q is not a test case file", entry.Name)
		}
		stem := strings.TrimSuffix(base, extension)
		if stem == "" {
			return Archive{}, fmt.Errorf("ZIP entry %q has an empty case name", entry.Name)
		}
		group := groups[stem]
		if group == nil {
			group = &zipCaseParts{}
			groups[stem] = group
		}
		isInput := extension == ".in"
		if (isInput && group.hasInput) || (!isInput && group.hasOutput) {
			return Archive{}, fmt.Errorf("ZIP case %q has duplicate input or output", stem)
		}
		if entry.UncompressedSize64 > uint64(limits.uncompressedBytes) {
			return Archive{}, fmt.Errorf("ZIP entry %q exceeds the uncompressed limit", entry.Name)
		}
		file, err := entry.Open()
		if err != nil {
			return Archive{}, fmt.Errorf("open ZIP entry %q: %w", entry.Name, err)
		}
		remaining := limits.uncompressedBytes - totalBytes
		content, readErr := io.ReadAll(io.LimitReader(file, remaining+1))
		closeErr := file.Close()
		if readErr != nil {
			return Archive{}, fmt.Errorf("read ZIP entry %q: %w", entry.Name, readErr)
		}
		if closeErr != nil {
			return Archive{}, fmt.Errorf("close ZIP entry %q: %w", entry.Name, closeErr)
		}
		totalBytes += int64(len(content))
		if totalBytes > limits.uncompressedBytes {
			return Archive{}, fmt.Errorf("ZIP archive exceeds %d uncompressed bytes", limits.uncompressedBytes)
		}
		if isInput {
			group.input = content
			group.hasInput = true
		} else {
			group.output = content
			group.hasOutput = true
		}
	}
	if len(groups) == 0 {
		return Archive{}, fmt.Errorf("ZIP archive contains no test cases")
	}

	names := make([]string, 0, len(groups))
	for name := range groups {
		names = append(names, name)
	}
	sort.Strings(names)
	cases := make([]Case, 0, len(names))
	for index, name := range names {
		group := groups[name]
		if !group.hasInput || !group.hasOutput {
			return Archive{}, fmt.Errorf("ZIP case %q must have both input and output", name)
		}
		cases = append(cases, Case{
			Ordinal: int32(index + 1), IsSample: false, Input: string(group.input), Output: string(group.output),
		})
	}
	return BuildArchive(cases)
}

func validateZIPName(name string) error {
	if name == "" || !utf8.ValidString(name) || strings.ContainsAny(name, "\x00\r\n") ||
		strings.Contains(name, `\`) || strings.HasPrefix(name, "/") || path.Clean(name) != name {
		return fmt.Errorf("invalid ZIP entry path")
	}
	segments := strings.Split(name, "/")
	for _, segment := range segments {
		if segment == "" || segment == "." || segment == ".." {
			return fmt.Errorf("invalid ZIP entry path")
		}
	}
	if strings.Contains(segments[0], ":") {
		return fmt.Errorf("invalid ZIP entry path")
	}
	return nil
}

func ImportZIP(ctx context.Context, pool *pgxpool.Pool, objects objstore.Store, params ImportParams) (ImportResult, error) {
	archive, err := ParseZIP(params.Archive)
	if err != nil {
		return ImportResult{}, err
	}
	return importArchive(ctx, pool, objects, params.ProblemID, params.CreatedBy, archive)
}

func ImportCases(ctx context.Context, pool *pgxpool.Pool, objects objstore.Store, params ImportCasesParams) (ImportResult, error) {
	archive, err := BuildArchive(params.Cases)
	if err != nil {
		return ImportResult{}, err
	}
	return importArchive(ctx, pool, objects, params.ProblemID, params.CreatedBy, archive)
}

func importArchive(ctx context.Context, pool *pgxpool.Pool, objects objstore.Store, problemID int64, createdBy uuid.UUID, archive Archive) (result ImportResult, returnErr error) {
	testSetID := uuid.New()
	result = ImportResult{
		TestSetID: testSetID, CaseCount: int32(len(archive.Cases)),
		StorageKey: fmt.Sprintf("uploads/testsets/%s/archive.zip", testSetID), ArchiveSHA256: archive.SHA256,
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return ImportResult{}, fmt.Errorf("begin test-set import: %w", err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	queries := sqldb.New(tx)
	if _, err := queries.LockProblemForTestSetImport(ctx, problemID); err != nil {
		return ImportResult{}, fmt.Errorf("lock problem %d for import: %w", problemID, err)
	}
	version, err := queries.GetNextTestSetVersion(ctx, problemID)
	if err != nil {
		return ImportResult{}, fmt.Errorf("allocate test-set version: %w", err)
	}
	result.VersionNum = version
	var totalBytes int64
	for _, item := range archive.Cases {
		totalBytes += int64(len(item.Input)) + int64(len(item.Output))
	}
	if err := queries.InsertTestSet(ctx, sqldb.InsertTestSetParams{
		ID: testSetID, ProblemID: problemID, VersionNum: version, StorageKey: result.StorageKey,
		ArchiveSha256: archive.SHA256, CaseCount: result.CaseCount,
		TotalUncompressedBytes: totalBytes, CreatedBy: createdBy,
	}); err != nil {
		return ImportResult{}, fmt.Errorf("insert test set: %w", err)
	}
	for _, item := range archive.Cases {
		prefix := fmt.Sprintf("uploads/testsets/%s/cases/%04d", testSetID, item.Ordinal)
		if err := queries.InsertTestCaseManifest(ctx, sqldb.InsertTestCaseManifestParams{
			TestsetID: testSetID, Ordinal: item.Ordinal, IsSample: item.IsSample,
			InputObjectKey: prefix + ".in", OutputObjectKey: prefix + ".out",
			InputSha256: item.InputSHA256, OutputSha256: item.OutputSHA256,
			InputBytes: int64(len(item.Input)), OutputBytes: int64(len(item.Output)),
		}); err != nil {
			return ImportResult{}, fmt.Errorf("insert test case %d manifest: %w", item.Ordinal, err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return ImportResult{}, fmt.Errorf("commit test-set metadata: %w", err)
	}

	ready := false
	defer func() {
		if ready {
			return
		}
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := sqldb.New(pool).MarkTestSetFailed(cleanupCtx, testSetID); err != nil {
			returnErr = errors.Join(returnErr, fmt.Errorf("mark imported test set failed: %w", err))
		}
	}()

	manifests, err := sqldb.New(pool).ListTestSetManifestsForArchive(ctx, testSetID)
	if err != nil {
		return result, fmt.Errorf("load imported manifest: %w", err)
	}
	if err := validateManifests(archive.Cases, manifests); err != nil {
		return result, fmt.Errorf("validate imported manifest: %w", err)
	}
	for index, item := range archive.Cases {
		manifest := manifests[index]
		if err := putBytes(ctx, objects, manifest.InputObjectKey, item.Input, item.InputSHA256); err != nil {
			return result, fmt.Errorf("upload imported input %d: %w", item.Ordinal, err)
		}
		if err := putBytes(ctx, objects, manifest.OutputObjectKey, item.Output, item.OutputSHA256); err != nil {
			return result, fmt.Errorf("upload imported output %d: %w", item.Ordinal, err)
		}
	}
	if err := putBytes(ctx, objects, result.StorageKey, archive.Data, archive.SHA256); err != nil {
		return result, fmt.Errorf("upload imported archive: %w", err)
	}
	affected, err := sqldb.New(pool).MarkTestSetReady(ctx, sqldb.MarkTestSetReadyParams{
		ID: testSetID, ArchiveSha256: archive.SHA256, CaseCount: result.CaseCount,
		TotalUncompressedBytes: totalBytes,
	})
	if err != nil {
		return result, fmt.Errorf("mark imported test set ready: %w", err)
	}
	if affected != 1 {
		return result, fmt.Errorf("mark imported test set ready: concurrent status change")
	}
	ready = true
	return result, nil
}
