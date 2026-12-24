// Command backup-tool synchronizes private object storage and performs cross-media SHA-256 reconciliation.
package main

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/awdec/modern-oj/apps/api/internal/config"
	"github.com/awdec/modern-oj/internal/objstore"
	sqldb "github.com/awdec/modern-oj/internal/store/db"
)

type objectRecord struct {
	Key       string `json:"key"`
	SHA256    string `json:"sha256"`
	SizeBytes int64  `json:"sizeBytes"`
}

type testSetRecord struct {
	TestSetID     string `json:"testSetId"`
	ProblemID     int64  `json:"problemId"`
	VersionNum    int32  `json:"versionNum"`
	Status        string `json:"status"`
	StorageKey    string `json:"storageKey"`
	ArchiveSHA256 string `json:"archiveSha256"`
}

type manifestCaseRecord struct {
	TestSetID       string `json:"testSetId"`
	Ordinal         int32  `json:"ordinal"`
	InputObjectKey  string `json:"inputObjectKey"`
	OutputObjectKey string `json:"outputObjectKey"`
	InputSHA256     string `json:"inputSha256"`
	OutputSHA256    string `json:"outputSha256"`
	InputBytes      int64  `json:"inputBytes"`
	OutputBytes     int64  `json:"outputBytes"`
}

type objectsManifest struct {
	GeneratedAtUTC string               `json:"generatedAtUtc"`
	Driver         string               `json:"driver"`
	Objects        []objectRecord       `json:"objects"`
	TestSets       []testSetRecord      `json:"testSets"`
	CaseManifests  []manifestCaseRecord `json:"caseManifests"`
}

type dbSnapshotStats struct {
	GeneratedAtUTC string           `json:"generatedAtUtc"`
	GooseVersion   int64            `json:"gooseVersion"`
	TableCounts    map[string]int64 `json:"tableCounts"`
}

var coreTables = []string{
	"problems",
	"problem_versions",
	"test_sets",
	"test_case_manifests",
	"submissions",
	"submission_test_results",
	"judge_attempts",
	"rejudge_batches",
	"users",
	"user_roles",
	"user_sessions",
	"invitation_codes",
	"audit_logs",
	"daily_check_ins",
}

func main() {
	mode := flag.String("mode", "", "operation mode: sync-objects | restore-objects | reconcile")
	backupDir := flag.String("dir", "", "backup root directory")
	databaseURL := flag.String("database-url", "", "optional PostgreSQL DSN override")
	requireDump := flag.Bool("require-dump", true, "require db/modern_oj.dump entry inside manifest.sha256 during reconcile")
	flag.Parse()

	if err := run(*mode, *backupDir, *databaseURL, *requireDump); err != nil {
		fmt.Fprintf(os.Stderr, "backup-tool: %v\n", err)
		os.Exit(1)
	}
}

func run(mode, backupDir, databaseURL string, requireDump bool) error {
	if strings.TrimSpace(backupDir) == "" {
		return fmt.Errorf("-dir is required")
	}

	objCfg, err := objstore.ConfigFromEnv()
	if err != nil {
		return fmt.Errorf("load objstore config: %w", err)
	}
	objects, err := objstore.New(objCfg)
	if err != nil {
		return fmt.Errorf("init objstore: %w", err)
	}

	if databaseURL == "" {
		cfg, err := config.Load()
		if err != nil {
			return fmt.Errorf("load config: %w", err)
		}
		databaseURL = cfg.DatabaseURL
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()

	switch mode {
	case "sync-objects":
		pool, err := pgxpool.New(ctx, databaseURL)
		if err != nil {
			return fmt.Errorf("connect database: %w", err)
		}
		defer pool.Close()
		return syncBackup(ctx, pool, objects, objCfg, backupDir)
	case "restore-objects":
		return restoreObjects(ctx, objects, backupDir)
	case "reconcile":
		pool, err := pgxpool.New(ctx, databaseURL)
		if err != nil {
			return fmt.Errorf("connect database: %w", err)
		}
		defer pool.Close()
		return reconcileBackup(ctx, pool, objects, backupDir, requireDump)
	default:
		return fmt.Errorf("unsupported -mode %q (want sync-objects, restore-objects, or reconcile)", mode)
	}
}

func syncBackup(ctx context.Context, pool *pgxpool.Pool, objects objstore.Store, objCfg objstore.Config, backupDir string) error {
	objectsDir := filepath.Join(backupDir, "objects")
	if err := os.MkdirAll(objectsDir, 0o700); err != nil {
		return fmt.Errorf("create objects backup dir: %w", err)
	}

	stats, err := collectDBStats(ctx, pool)
	if err != nil {
		return err
	}
	if err := writeJSONFile(filepath.Join(backupDir, "db_snapshot_stats.json"), stats); err != nil {
		return err
	}

	testSets, err := queryDBTestSets(ctx, pool)
	if err != nil {
		return err
	}
	caseManifests, err := queryDBCaseManifests(ctx, pool)
	if err != nil {
		return err
	}

	seenKeys := make(map[string]objectRecord, len(testSets)+len(caseManifests)*2)
	for _, ts := range testSets {
		rec, err := copyFromStore(ctx, objects, ts.StorageKey, objectsDir)
		if err != nil {
			return fmt.Errorf("backup archive %q for test_set %s: %w", ts.StorageKey, ts.TestSetID, err)
		}
		if ts.ArchiveSHA256 != "" && rec.SHA256 != ts.ArchiveSHA256 {
			return fmt.Errorf("archive %q sha256 mismatch: store=%s db=%s", ts.StorageKey, rec.SHA256, ts.ArchiveSHA256)
		}
		seenKeys[rec.Key] = rec
	}

	for _, cm := range caseManifests {
		for _, pair := range []struct {
			key   string
			sha   string
			bytes int64
		}{
			{key: cm.InputObjectKey, sha: cm.InputSHA256, bytes: cm.InputBytes},
			{key: cm.OutputObjectKey, sha: cm.OutputSHA256, bytes: cm.OutputBytes},
		} {
			if _, exists := seenKeys[pair.key]; exists {
				continue
			}
			rec, err := copyFromStore(ctx, objects, pair.key, objectsDir)
			if err != nil {
				return fmt.Errorf("backup case object %q (test_set %s #%d): %w", pair.key, cm.TestSetID, cm.Ordinal, err)
			}
			if rec.SHA256 != pair.sha || rec.SizeBytes != pair.bytes {
				return fmt.Errorf("case object %q mismatch: store=(%s,%d) db=(%s,%d)", pair.key, rec.SHA256, rec.SizeBytes, pair.sha, pair.bytes)
			}
			seenKeys[rec.Key] = rec
		}
	}

	imageKeys, err := sqldb.New(pool).ListStatementImageKeys(ctx)
	if err != nil {
		return fmt.Errorf("list statement images: %w", err)
	}
	for _, key := range imageKeys {
		rec, err := copyFromStore(ctx, objects, key, objectsDir)
		if err != nil {
			return fmt.Errorf("backup statement image %q: %w", key, err)
		}
		if rec.SHA256 != strings.TrimSuffix(filepath.Base(key), filepath.Ext(key)) {
			return fmt.Errorf("statement image checksum mismatch: %q", key)
		}
		seenKeys[key] = rec
	}

	// Capture any remaining files under file:// object storage root (e.g., pending/archived uploads).
	if objCfg.Driver == "" || objCfg.Driver == "file" {
		if _, err := os.Stat(objCfg.FileRoot); err == nil {
			err = filepath.WalkDir(objCfg.FileRoot, func(p string, d fs.DirEntry, walkErr error) error {
				if walkErr != nil {
					return walkErr
				}
				if d.IsDir() {
					return nil
				}
				rel, err := filepath.Rel(objCfg.FileRoot, p)
				if err != nil {
					return err
				}
				key := filepath.ToSlash(rel)
				if _, exists := seenKeys[key]; exists {
					return nil
				}
				rec, err := copyFromStore(ctx, objects, key, objectsDir)
				if err != nil {
					return fmt.Errorf("backup file object %q: %w", key, err)
				}
				seenKeys[key] = rec
				return nil
			})
			if err != nil {
				return fmt.Errorf("walk local objstore root: %w", err)
			}
		}
	}

	records := make([]objectRecord, 0, len(seenKeys))
	for _, rec := range seenKeys {
		records = append(records, rec)
	}
	sort.Slice(records, func(i, j int) bool { return records[i].Key < records[j].Key })

	manifest := objectsManifest{
		GeneratedAtUTC: time.Now().UTC().Format(time.RFC3339),
		Driver:         objCfg.Driver,
		Objects:        records,
		TestSets:       testSets,
		CaseManifests:  caseManifests,
	}
	return writeJSONFile(filepath.Join(backupDir, "objects_manifest.json"), manifest)
}

func restoreObjects(ctx context.Context, objects objstore.Store, backupDir string) error {
	var manifest objectsManifest
	if err := readJSONFile(filepath.Join(backupDir, "objects_manifest.json"), &manifest); err != nil {
		return err
	}
	objectsDir := filepath.Join(backupDir, "objects")

	for _, rec := range manifest.Objects {
		localPath, err := safeJoin(objectsDir, rec.Key)
		if err != nil {
			return fmt.Errorf("invalid object key %q in manifest: %w", rec.Key, err)
		}
		gotSHA, gotSize, err := hashFile(localPath)
		if err != nil {
			return fmt.Errorf("hash backup object %q: %w", rec.Key, err)
		}
		if gotSHA != rec.SHA256 || gotSize != rec.SizeBytes {
			return fmt.Errorf("backup object %q integrity check failed: got (%s, %d), want (%s, %d)", rec.Key, gotSHA, gotSize, rec.SHA256, rec.SizeBytes)
		}

		f, err := os.Open(localPath)
		if err != nil {
			return fmt.Errorf("open backup object %q: %w", rec.Key, err)
		}
		putErr := objects.Put(ctx, objstore.PutInput{
			Key:    rec.Key,
			Body:   f,
			Size:   rec.SizeBytes,
			SHA256: rec.SHA256,
		})
		_ = f.Close()
		if putErr != nil {
			return fmt.Errorf("restore object %q: %w", rec.Key, putErr)
		}

		rc, err := objects.Get(ctx, rec.Key)
		if err != nil {
			return fmt.Errorf("verify restored object %q: %w", rec.Key, err)
		}
		storeSHA, storeSize, hashErr := hashReader(rc)
		_ = rc.Close()
		if hashErr != nil {
			return fmt.Errorf("hash restored object %q: %w", rec.Key, hashErr)
		}
		if storeSHA != rec.SHA256 || storeSize != rec.SizeBytes {
			return fmt.Errorf("restored object %q mismatch: got (%s, %d), want (%s, %d)", rec.Key, storeSHA, storeSize, rec.SHA256, rec.SizeBytes)
		}
	}
	return nil
}

func reconcileBackup(ctx context.Context, pool *pgxpool.Pool, objects objstore.Store, backupDir string, requireDump bool) error {
	shaEntries, err := verifyManifestSHAFile(backupDir, filepath.Join(backupDir, "manifest.sha256"))
	if err != nil {
		return err
	}
	for _, required := range []string{"db_snapshot_stats.json", "objects_manifest.json"} {
		if _, ok := shaEntries[required]; !ok {
			return fmt.Errorf("manifest.sha256 missing required entry %q", required)
		}
	}
	if requireDump {
		if _, ok := shaEntries["db/modern_oj.dump"]; !ok {
			return fmt.Errorf("manifest.sha256 missing required entry %q", "db/modern_oj.dump")
		}
	}

	var expectedStats dbSnapshotStats
	if err := readJSONFile(filepath.Join(backupDir, "db_snapshot_stats.json"), &expectedStats); err != nil {
		return err
	}
	actualStats, err := collectDBStats(ctx, pool)
	if err != nil {
		return err
	}
	if actualStats.GooseVersion != expectedStats.GooseVersion {
		return fmt.Errorf("goose version mismatch: restored=%d backup=%d", actualStats.GooseVersion, expectedStats.GooseVersion)
	}
	for _, table := range coreTables {
		if actualStats.TableCounts[table] != expectedStats.TableCounts[table] {
			return fmt.Errorf("table %s count mismatch: restored=%d backup=%d", table, actualStats.TableCounts[table], expectedStats.TableCounts[table])
		}
	}

	var manifest objectsManifest
	if err := readJSONFile(filepath.Join(backupDir, "objects_manifest.json"), &manifest); err != nil {
		return err
	}
	manifestByKey := make(map[string]objectRecord, len(manifest.Objects))
	for _, rec := range manifest.Objects {
		manifestByKey[rec.Key] = rec
		relObj := filepath.ToSlash(filepath.Join("objects", filepath.FromSlash(rec.Key)))
		if _, ok := shaEntries[relObj]; !ok {
			return fmt.Errorf("manifest.sha256 missing backed-up object %q", relObj)
		}
	}

	imageKeys, err := sqldb.New(pool).ListStatementImageKeys(ctx)
	if err != nil {
		return fmt.Errorf("list restored statement images: %w", err)
	}
	for _, key := range imageKeys {
		digest := strings.TrimSuffix(filepath.Base(key), filepath.Ext(key))
		if err := verifyTargetObject(ctx, objects, manifestByKey, key, digest, -1); err != nil {
			return fmt.Errorf("verify statement image %q: %w", key, err)
		}
	}

	dbTestSets, err := queryDBTestSets(ctx, pool)
	if err != nil {
		return err
	}
	for _, ts := range dbTestSets {
		if err := verifyTargetObject(ctx, objects, manifestByKey, ts.StorageKey, ts.ArchiveSHA256, -1); err != nil {
			return fmt.Errorf("test_set %s archive: %w", ts.TestSetID, err)
		}
	}

	dbCaseManifests, err := queryDBCaseManifests(ctx, pool)
	if err != nil {
		return err
	}
	for _, cm := range dbCaseManifests {
		if err := verifyTargetObject(ctx, objects, manifestByKey, cm.InputObjectKey, cm.InputSHA256, cm.InputBytes); err != nil {
			return fmt.Errorf("test_set %s case #%d input: %w", cm.TestSetID, cm.Ordinal, err)
		}
		if err := verifyTargetObject(ctx, objects, manifestByKey, cm.OutputObjectKey, cm.OutputSHA256, cm.OutputBytes); err != nil {
			return fmt.Errorf("test_set %s case #%d output: %w", cm.TestSetID, cm.Ordinal, err)
		}
	}

	return nil
}

func verifyTargetObject(ctx context.Context, objects objstore.Store, manifestByKey map[string]objectRecord, key, expectedSHA string, expectedBytes int64) error {
	manRec, ok := manifestByKey[key]
	if !ok {
		return fmt.Errorf("object %q missing from objects_manifest.json", key)
	}
	rc, err := objects.Get(ctx, key)
	if err != nil {
		return fmt.Errorf("object %q missing in target objstore: %w", key, err)
	}
	gotSHA, gotSize, hashErr := hashReader(rc)
	_ = rc.Close()
	if hashErr != nil {
		return fmt.Errorf("hash target object %q: %w", key, hashErr)
	}
	if gotSHA != manRec.SHA256 || gotSize != manRec.SizeBytes {
		return fmt.Errorf("cross-media mismatch for %q: target=(%s,%d) manifest=(%s,%d)", key, gotSHA, gotSize, manRec.SHA256, manRec.SizeBytes)
	}
	if expectedSHA != "" && gotSHA != expectedSHA {
		return fmt.Errorf("DB sha256 mismatch for %q: db=%s target=%s", key, expectedSHA, gotSHA)
	}
	if expectedBytes >= 0 && gotSize != expectedBytes {
		return fmt.Errorf("DB size mismatch for %q: db=%d target=%d", key, expectedBytes, gotSize)
	}
	return nil
}

func collectDBStats(ctx context.Context, pool *pgxpool.Pool) (dbSnapshotStats, error) {
	var gooseVersion int64
	if err := pool.QueryRow(ctx, `SELECT COALESCE(MAX(version_id), 0) FROM goose_db_version WHERE is_applied`).Scan(&gooseVersion); err != nil {
		return dbSnapshotStats{}, fmt.Errorf("query goose_db_version: %w", err)
	}
	counts := make(map[string]int64, len(coreTables))
	for _, table := range coreTables {
		var count int64
		if err := pool.QueryRow(ctx, "SELECT count(*)::bigint FROM "+table).Scan(&count); err != nil {
			return dbSnapshotStats{}, fmt.Errorf("count table %s: %w", table, err)
		}
		counts[table] = count
	}
	return dbSnapshotStats{
		GeneratedAtUTC: time.Now().UTC().Format(time.RFC3339),
		GooseVersion:   gooseVersion,
		TableCounts:    counts,
	}, nil
}

func queryDBTestSets(ctx context.Context, pool *pgxpool.Pool) ([]testSetRecord, error) {
	rows, err := pool.Query(ctx, `
		SELECT id::text, problem_id, version_num, status, storage_key, COALESCE(archive_sha256, '')
		FROM test_sets
		WHERE status = 'READY' AND storage_key <> ''
		ORDER BY problem_id, version_num
	`)
	if err != nil {
		return nil, fmt.Errorf("query test_sets: %w", err)
	}
	defer rows.Close()

	var out []testSetRecord
	for rows.Next() {
		var rec testSetRecord
		if err := rows.Scan(&rec.TestSetID, &rec.ProblemID, &rec.VersionNum, &rec.Status, &rec.StorageKey, &rec.ArchiveSHA256); err != nil {
			return nil, fmt.Errorf("scan test_set row: %w", err)
		}
		out = append(out, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate test_sets: %w", err)
	}
	return out, nil
}

func queryDBCaseManifests(ctx context.Context, pool *pgxpool.Pool) ([]manifestCaseRecord, error) {
	rows, err := pool.Query(ctx, `
		SELECT m.testset_id::text, m.ordinal, m.input_object_key, m.output_object_key, m.input_sha256, m.output_sha256, m.input_bytes, m.output_bytes
		FROM test_case_manifests m
		JOIN test_sets ts ON ts.id = m.testset_id
		WHERE ts.status = 'READY'
		ORDER BY m.testset_id, m.ordinal
	`)
	if err != nil {
		return nil, fmt.Errorf("query test_case_manifests: %w", err)
	}
	defer rows.Close()

	var out []manifestCaseRecord
	for rows.Next() {
		var rec manifestCaseRecord
		if err := rows.Scan(&rec.TestSetID, &rec.Ordinal, &rec.InputObjectKey, &rec.OutputObjectKey, &rec.InputSHA256, &rec.OutputSHA256, &rec.InputBytes, &rec.OutputBytes); err != nil {
			return nil, fmt.Errorf("scan test_case_manifest row: %w", err)
		}
		out = append(out, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate test_case_manifests: %w", err)
	}
	return out, nil
}

func copyFromStore(ctx context.Context, objects objstore.Store, key, objectsDir string) (objectRecord, error) {
	destPath, err := safeJoin(objectsDir, key)
	if err != nil {
		return objectRecord{}, err
	}
	if err := os.MkdirAll(filepath.Dir(destPath), 0o700); err != nil {
		return objectRecord{}, fmt.Errorf("mkdir %s: %w", filepath.Dir(destPath), err)
	}
	rc, err := objects.Get(ctx, key)
	if err != nil {
		return objectRecord{}, err
	}
	defer rc.Close()

	tmpPath := destPath + ".tmp"
	f, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return objectRecord{}, fmt.Errorf("open temp object file: %w", err)
	}
	h := sha256.New()
	written, copyErr := io.Copy(io.MultiWriter(f, h), rc)
	closeErr := f.Close()
	if copyErr != nil || closeErr != nil {
		_ = os.Remove(tmpPath)
		if copyErr != nil {
			return objectRecord{}, fmt.Errorf("copy object stream: %w", copyErr)
		}
		return objectRecord{}, fmt.Errorf("close object temp file: %w", closeErr)
	}
	if err := os.Rename(tmpPath, destPath); err != nil {
		_ = os.Remove(tmpPath)
		return objectRecord{}, fmt.Errorf("commit object file: %w", err)
	}
	return objectRecord{
		Key:       key,
		SHA256:    hex.EncodeToString(h.Sum(nil)),
		SizeBytes: written,
	}, nil
}

func verifyManifestSHAFile(backupDir, manifestPath string) (map[string]string, error) {
	f, err := os.Open(manifestPath)
	if err != nil {
		return nil, fmt.Errorf("open manifest.sha256: %w", err)
	}
	defer f.Close()

	entries := make(map[string]string)
	scanner := bufio.NewScanner(f)
	lineNo := 0
	for scanner.Scan() {
		lineNo++
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, "  ", 2)
		if len(parts) != 2 {
			return nil, fmt.Errorf("malformed manifest.sha256 line %d", lineNo)
		}
		wantSHA := strings.ToLower(strings.TrimSpace(parts[0]))
		relPath := filepath.ToSlash(strings.TrimPrefix(strings.TrimSpace(parts[1]), "./"))
		targetPath, err := safeJoin(backupDir, relPath)
		if err != nil {
			return nil, fmt.Errorf("unsafe path in manifest.sha256 line %d: %w", lineNo, err)
		}
		gotSHA, _, err := hashFile(targetPath)
		if err != nil {
			return nil, fmt.Errorf("hash manifest entry %q: %w", relPath, err)
		}
		if gotSHA != wantSHA {
			return nil, fmt.Errorf("sha256 mismatch for %q: got=%s want=%s", relPath, gotSHA, wantSHA)
		}
		entries[relPath] = wantSHA
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("scan manifest.sha256: %w", err)
	}
	if len(entries) == 0 {
		return nil, fmt.Errorf("manifest.sha256 is empty")
	}
	return entries, nil
}

func safeJoin(root, rel string) (string, error) {
	cleaned := filepath.Clean(filepath.FromSlash(rel))
	if cleaned == "." || cleaned == ".." || filepath.IsAbs(cleaned) || strings.HasPrefix(cleaned, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("path escapes root: %q", rel)
	}
	joined := filepath.Join(root, cleaned)
	absRoot, err := filepath.Abs(root)
	if err != nil {
		return "", err
	}
	absJoined, err := filepath.Abs(joined)
	if err != nil {
		return "", err
	}
	if absJoined != absRoot && !strings.HasPrefix(absJoined, absRoot+string(filepath.Separator)) {
		return "", fmt.Errorf("path escapes root: %q", rel)
	}
	return absJoined, nil
}

func hashFile(path string) (string, int64, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", 0, err
	}
	defer f.Close()
	return hashReader(f)
}

func hashReader(r io.Reader) (string, int64, error) {
	h := sha256.New()
	n, err := io.Copy(h, r)
	if err != nil {
		return "", 0, err
	}
	return hex.EncodeToString(h.Sum(nil)), n, nil
}

func writeJSONFile(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal %s: %w", path, err)
	}
	data = append(data, '\n')
	return os.WriteFile(path, data, 0o600)
}

func readJSONFile(path string, dst any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("read %s: %w", path, err)
	}
	if err := json.Unmarshal(data, dst); err != nil {
		return fmt.Errorf("decode %s: %w", path, err)
	}
	return nil
}
