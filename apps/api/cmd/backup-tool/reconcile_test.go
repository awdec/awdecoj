package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"image"
	"image/png"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/testset"
)

func TestBackupObjectSyncRestoreAndCrossMediaReconcile(t *testing.T) {
	baseURL := os.Getenv("TEST_DATABASE_URL")
	if baseURL == "" {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatal("TEST_DATABASE_URL is required when REQUIRE_DB_TESTS=1")
		}
		t.Skip("set TEST_DATABASE_URL to run backup-tool reconciliation integration tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var suffix [6]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	schemaName := "backup_it_" + hex.EncodeToString(suffix[:])

	rootPool, err := pgxpool.New(ctx, baseURL)
	if err != nil {
		t.Fatalf("connect root pool: %v", err)
	}
	t.Cleanup(func() {
		_, _ = rootPool.Exec(context.Background(), "DROP SCHEMA IF EXISTS "+schemaName+" CASCADE")
		rootPool.Close()
	})
	if _, err := rootPool.Exec(ctx, "CREATE SCHEMA "+schemaName); err != nil {
		t.Fatalf("create schema: %v", err)
	}

	parsed, err := url.Parse(baseURL)
	if err != nil {
		t.Fatal(err)
	}
	q := parsed.Query()
	q.Set("search_path", schemaName)
	parsed.RawQuery = q.Encode()
	scopedURL := parsed.String()

	sqlDB, err := sql.Open("pgx", scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	if err := migrations.Up(sqlDB); err != nil {
		_ = sqlDB.Close()
		t.Fatalf("migrations.Up: %v", err)
	}
	_ = sqlDB.Close()

	pool, err := pgxpool.New(ctx, scopedURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	srcRoot := t.TempDir()
	dstRoot := t.TempDir()
	backupDir := t.TempDir()

	srcStore, err := objstore.New(objstore.Config{Driver: "file", FileRoot: srcRoot})
	if err != nil {
		t.Fatal(err)
	}
	dstStore, err := objstore.New(objstore.Config{Driver: "file", FileRoot: dstRoot})
	if err != nil {
		t.Fatal(err)
	}

	archived, err := testset.ArchiveLegacy(ctx, pool, srcStore)
	if err != nil {
		t.Fatalf("ArchiveLegacy: %v", err)
	}
	if archived.TestSets == 0 || archived.Cases == 0 {
		t.Fatalf("expected seeded test sets & cases archived, got %+v", archived)
	}

	// 对象存储不能依赖遍历本地目录才能找到历史题面图片。
	var picture bytes.Buffer
	if err := png.Encode(&picture, image.NewGray(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(picture.Bytes()))
	key := "statement-images/" + digest + ".png"
	if err := srcStore.Put(ctx, objstore.PutInput{Key: key, Body: bytes.NewReader(picture.Bytes()), Size: int64(picture.Len()), SHA256: digest}); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "UPDATE problem_versions SET statement_md=$1 WHERE problem_id=1", "![图](/api/v1/"+key+")"); err != nil {
		t.Fatal(err)
	}
	// 先验证不遍历文件系统的路径，再执行原有的本地全量备份恢复。
	remoteDir := t.TempDir()
	if err := syncBackup(ctx, pool, srcStore, objstore.Config{Driver: "s3"}, remoteDir); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(remoteDir, "objects", key)); err != nil {
		t.Fatalf("version image absent from backup: %v", err)
	}
	if err := syncBackup(ctx, pool, srcStore, objstore.Config{Driver: "file", FileRoot: srcRoot}, backupDir); err != nil {
		t.Fatalf("syncBackup: %v", err)
	}
	if err := writeTestManifestSHA(backupDir); err != nil {
		t.Fatalf("write manifest.sha256: %v", err)
	}

	// Restore objects into a brand new empty object store root and reconcile cross-media hashes.
	if err := restoreObjects(ctx, dstStore, backupDir); err != nil {
		t.Fatalf("restoreObjects: %v", err)
	}
	if err := reconcileBackup(ctx, pool, dstStore, backupDir, false); err != nil {
		t.Fatalf("reconcileBackup: %v", err)
	}

	if err := dstStore.Delete(ctx, key); err != nil {
		t.Fatal(err)
	}
	if err := reconcileBackup(ctx, pool, dstStore, backupDir, false); err == nil {
		t.Fatal("missing statement image not detected")
	}
	if err := restoreObjects(ctx, dstStore, backupDir); err != nil {
		t.Fatal(err)
	}

	// Corrupt one restored object in dstRoot and assert cross-media reconcile fails loudly.
	var sample manifestCaseRecord
	var manifest objectsManifest
	if err := readJSONFile(filepath.Join(backupDir, "objects_manifest.json"), &manifest); err != nil {
		t.Fatal(err)
	}
	if len(manifest.CaseManifests) == 0 {
		t.Fatal("expected non-empty caseManifests in objects_manifest.json")
	}
	sample = manifest.CaseManifests[0]
	if err := os.WriteFile(filepath.Join(dstRoot, filepath.FromSlash(sample.InputObjectKey)), []byte("tampered"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := reconcileBackup(ctx, pool, dstStore, backupDir, false); err == nil {
		t.Fatal("expected reconcileBackup to fail after target objstore corruption")
	}

	// Restore again so dstRoot is clean, then corrupt the backup manifest and assert reconcile fails.
	if err := restoreObjects(ctx, dstStore, backupDir); err != nil {
		t.Fatalf("re-restore objects: %v", err)
	}
	if err := os.WriteFile(filepath.Join(backupDir, "objects", filepath.FromSlash(sample.InputObjectKey)), []byte("tampered"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := reconcileBackup(ctx, pool, dstStore, backupDir, false); err == nil {
		t.Fatal("expected reconcileBackup to fail after backup archive tampering")
	}
}

func writeTestManifestSHA(backupDir string) error {
	var lines []string
	for _, rel := range []string{"db_snapshot_stats.json", "objects_manifest.json"} {
		sum, _, err := hashFile(filepath.Join(backupDir, rel))
		if err != nil {
			return err
		}
		lines = append(lines, fmt.Sprintf("%s  %s", sum, rel))
	}
	var manifest objectsManifest
	if err := readJSONFile(filepath.Join(backupDir, "objects_manifest.json"), &manifest); err != nil {
		return err
	}
	for _, obj := range manifest.Objects {
		rel := filepath.ToSlash(filepath.Join("objects", filepath.FromSlash(obj.Key)))
		sum, _, err := hashFile(filepath.Join(backupDir, filepath.FromSlash(rel)))
		if err != nil {
			return err
		}
		lines = append(lines, fmt.Sprintf("%s  %s", sum, rel))
	}
	return os.WriteFile(filepath.Join(backupDir, "manifest.sha256"), []byte(strings.Join(lines, "\n")+"\n"), 0o600)
}
