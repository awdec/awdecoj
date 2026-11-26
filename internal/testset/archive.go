// Package testset builds and archives immutable judge test sets.
package testset

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/awdec/modern-oj/internal/objstore"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

const (
	maxCases             = 400
	maxUncompressedBytes = 256 << 20
)

type Case struct {
	Ordinal  int32
	IsSample bool
	Input    string
	Output   string
}

type ArchivedCase struct {
	Ordinal      int32
	IsSample     bool
	Input        []byte
	Output       []byte
	InputSHA256  string
	OutputSHA256 string
}

type Archive struct {
	Data   []byte
	SHA256 string
	Cases  []ArchivedCase
}

type ArchiveResult struct {
	TestSets int
	Cases    int
}

func BuildArchive(input []Case) (Archive, error) {
	if len(input) == 0 || len(input) > maxCases {
		return Archive{}, fmt.Errorf("test case count must be between 1 and %d", maxCases)
	}
	cases := append([]Case(nil), input...)
	sort.Slice(cases, func(i, j int) bool { return cases[i].Ordinal < cases[j].Ordinal })

	var buffer bytes.Buffer
	zipWriter := zip.NewWriter(&buffer)
	archived := make([]ArchivedCase, 0, len(cases))
	var totalBytes int64
	for index, testCase := range cases {
		if testCase.Ordinal <= 0 || (index > 0 && testCase.Ordinal == cases[index-1].Ordinal) {
			return Archive{}, fmt.Errorf("test case ordinals must be positive and unique")
		}
		item := ArchivedCase{
			Ordinal:  testCase.Ordinal,
			IsSample: testCase.IsSample,
			Input:    normalizeNewlines(testCase.Input),
			Output:   normalizeNewlines(testCase.Output),
		}
		item.InputSHA256 = bytesSHA256(item.Input)
		item.OutputSHA256 = bytesSHA256(item.Output)
		totalBytes += int64(len(item.Input)) + int64(len(item.Output))
		if totalBytes > maxUncompressedBytes {
			return Archive{}, fmt.Errorf("test set exceeds %d uncompressed bytes", maxUncompressedBytes)
		}
		name := fmt.Sprintf("%04d", item.Ordinal)
		if err := writeZipFile(zipWriter, name+".in", item.Input); err != nil {
			return Archive{}, err
		}
		if err := writeZipFile(zipWriter, name+".out", item.Output); err != nil {
			return Archive{}, err
		}
		archived = append(archived, item)
	}
	if err := zipWriter.Close(); err != nil {
		return Archive{}, fmt.Errorf("close test-set archive: %w", err)
	}
	return Archive{Data: buffer.Bytes(), SHA256: bytesSHA256(buffer.Bytes()), Cases: archived}, nil
}

func ArchiveLegacy(ctx context.Context, pool *pgxpool.Pool, objects objstore.Store) (ArchiveResult, error) {
	queries := sqldb.New(pool)
	pending, err := queries.ListTestSetsPendingArchive(ctx)
	if err != nil {
		return ArchiveResult{}, fmt.Errorf("list pending test sets: %w", err)
	}
	var result ArchiveResult
	for _, testSet := range pending {
		rows, err := queries.ListLegacyCasesForArchive(ctx, testSet.ProblemID)
		if err != nil {
			return result, fmt.Errorf("list legacy cases for test set %s: %w", testSet.ID, err)
		}
		cases := make([]Case, 0, len(rows))
		for _, row := range rows {
			cases = append(cases, Case{
				Ordinal: row.Ordinal, IsSample: row.IsSample, Input: row.InputText, Output: row.ExpectedOutputText,
			})
		}
		archive, err := BuildArchive(cases)
		if err != nil {
			return result, fmt.Errorf("build test set %s: %w", testSet.ID, err)
		}
		manifests, err := queries.ListTestSetManifestsForArchive(ctx, testSet.ID)
		if err != nil {
			return result, fmt.Errorf("list manifest for test set %s: %w", testSet.ID, err)
		}
		if err := validateManifests(archive.Cases, manifests); err != nil {
			return result, fmt.Errorf("validate test set %s manifest: %w", testSet.ID, err)
		}

		var totalBytes int64
		for index, item := range archive.Cases {
			manifest := manifests[index]
			if err := putBytes(ctx, objects, manifest.InputObjectKey, item.Input, item.InputSHA256); err != nil {
				return result, fmt.Errorf("upload test set %s input %d: %w", testSet.ID, item.Ordinal, err)
			}
			if err := putBytes(ctx, objects, manifest.OutputObjectKey, item.Output, item.OutputSHA256); err != nil {
				return result, fmt.Errorf("upload test set %s output %d: %w", testSet.ID, item.Ordinal, err)
			}
			totalBytes += int64(len(item.Input)) + int64(len(item.Output))
		}
		if err := putBytes(ctx, objects, testSet.StorageKey, archive.Data, archive.SHA256); err != nil {
			return result, fmt.Errorf("upload test set %s archive: %w", testSet.ID, err)
		}
		affected, err := queries.MarkTestSetReady(ctx, sqldb.MarkTestSetReadyParams{
			ID: testSet.ID, ArchiveSha256: archive.SHA256, CaseCount: int32(len(archive.Cases)),
			TotalUncompressedBytes: totalBytes,
		})
		if err != nil {
			return result, fmt.Errorf("mark test set %s ready: %w", testSet.ID, err)
		}
		if affected != 1 {
			return result, fmt.Errorf("mark test set %s ready: concurrent status change", testSet.ID)
		}
		result.TestSets++
		result.Cases += len(archive.Cases)
	}
	return result, nil
}

func validateManifests(cases []ArchivedCase, manifests []sqldb.ListTestSetManifestsForArchiveRow) error {
	if len(cases) != len(manifests) {
		return fmt.Errorf("case count mismatch: archive %d, manifest %d", len(cases), len(manifests))
	}
	for index, item := range cases {
		manifest := manifests[index]
		if item.Ordinal != manifest.Ordinal || item.IsSample != manifest.IsSample ||
			item.InputSHA256 != manifest.InputSha256 || item.OutputSHA256 != manifest.OutputSha256 ||
			int64(len(item.Input)) != manifest.InputBytes || int64(len(item.Output)) != manifest.OutputBytes {
			return fmt.Errorf("case %d metadata mismatch", item.Ordinal)
		}
	}
	return nil
}

func putBytes(ctx context.Context, objects objstore.Store, key string, data []byte, digest string) error {
	return objects.Put(ctx, objstore.PutInput{
		Key: key, Body: bytes.NewReader(data), Size: int64(len(data)), SHA256: digest,
	})
}

func writeZipFile(writer *zip.Writer, name string, data []byte) error {
	header := &zip.FileHeader{Name: name, Method: zip.Deflate}
	header.SetModTime(time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC))
	file, err := writer.CreateHeader(header)
	if err != nil {
		return fmt.Errorf("create ZIP entry %s: %w", name, err)
	}
	if _, err := file.Write(data); err != nil {
		return fmt.Errorf("write ZIP entry %s: %w", name, err)
	}
	return nil
}

func normalizeNewlines(value string) []byte {
	value = strings.ReplaceAll(value, "\r\n", "\n")
	value = strings.ReplaceAll(value, "\r", "\n")
	return []byte(value)
}

func bytesSHA256(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
