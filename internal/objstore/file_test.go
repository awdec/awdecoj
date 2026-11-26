package objstore

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func digestHex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func TestFileStoreRoundTripAndPermissions(t *testing.T) {
	root := filepath.Join(t.TempDir(), "objects")
	store, err := New(Config{Driver: "file", FileRoot: root})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	content := []byte("1 2\n3\n")
	input := PutInput{
		Key:    "testsets/00000000-0000-0000-0000-000000000001/cases/0001.in",
		Body:   bytes.NewReader(content),
		Size:   int64(len(content)),
		SHA256: digestHex(content),
	}
	if err := store.Put(ctx, input); err != nil {
		t.Fatalf("Put: %v", err)
	}

	reader, err := store.Get(ctx, input.Key)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	got, err := io.ReadAll(reader)
	if err != nil {
		t.Fatal(err)
	}
	if err := reader.Close(); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, content) {
		t.Fatalf("content = %q, want %q", got, content)
	}

	rootInfo, err := os.Stat(root)
	if err != nil {
		t.Fatal(err)
	}
	if got := rootInfo.Mode().Perm(); got != 0o700 {
		t.Fatalf("root mode = %o, want 700", got)
	}
	objectInfo, err := os.Stat(filepath.Join(root, filepath.FromSlash(input.Key)))
	if err != nil {
		t.Fatal(err)
	}
	if got := objectInfo.Mode().Perm(); got != 0o600 {
		t.Fatalf("object mode = %o, want 600", got)
	}

	if err := store.Delete(ctx, input.Key); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if err := store.Delete(ctx, input.Key); err != nil {
		t.Fatalf("idempotent Delete: %v", err)
	}
	if _, err := store.Get(ctx, input.Key); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Get deleted object err = %v, want ErrNotFound", err)
	}
}

func TestFileStoreRejectsUnsafeKeys(t *testing.T) {
	store, err := New(Config{Driver: "file", FileRoot: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"", "../secret", "/absolute", "a//b", "a/./b", "a/../b", `a\b`, "a/"} {
		t.Run(key, func(t *testing.T) {
			err := store.Put(context.Background(), PutInput{
				Key: key, Body: bytes.NewReader([]byte("x")), Size: 1, SHA256: digestHex([]byte("x")),
			})
			if err == nil {
				t.Fatalf("Put(%q) succeeded", key)
			}
		})
	}
}

func TestFileStoreRejectsSymlinkEscape(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	if err := os.Symlink(outside, filepath.Join(root, "escape")); err != nil {
		t.Fatal(err)
	}
	store, err := New(Config{Driver: "file", FileRoot: root})
	if err != nil {
		t.Fatal(err)
	}
	key := "escape/secret.txt"
	err = store.Put(context.Background(), PutInput{
		Key: key, Body: bytes.NewReader([]byte("x")), Size: 1, SHA256: digestHex([]byte("x")),
	})
	if err == nil {
		t.Fatal("Put through symlink succeeded")
	}
	if _, err := os.Stat(filepath.Join(outside, "secret.txt")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("outside file stat err = %v, want not exist", err)
	}
}

func TestFileStoreValidatesDigestAndSize(t *testing.T) {
	root := t.TempDir()
	store, err := New(Config{Driver: "file", FileRoot: root})
	if err != nil {
		t.Fatal(err)
	}
	for name, input := range map[string]PutInput{
		"size": {
			Key: "size.bin", Body: bytes.NewReader([]byte("abc")), Size: 2, SHA256: digestHex([]byte("abc")),
		},
		"digest": {
			Key: "digest.bin", Body: bytes.NewReader([]byte("abc")), Size: 3, SHA256: digestHex([]byte("other")),
		},
	} {
		t.Run(name, func(t *testing.T) {
			if err := store.Put(context.Background(), input); err == nil {
				t.Fatal("Put succeeded")
			}
			if _, err := store.Get(context.Background(), input.Key); !errors.Is(err, ErrNotFound) {
				t.Fatalf("Get err = %v, want ErrNotFound", err)
			}
		})
	}
}
