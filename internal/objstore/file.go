package objstore

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

type fileStore struct {
	root string
}

func newFileStore(root string) (*fileStore, error) {
	if strings.TrimSpace(root) == "" {
		root = ".data/objstore"
	}
	if err := os.MkdirAll(root, 0o700); err != nil {
		return nil, fmt.Errorf("create object store root: %w", err)
	}
	resolved, err := filepath.EvalSymlinks(root)
	if err != nil {
		return nil, fmt.Errorf("resolve object store root: %w", err)
	}
	absolute, err := filepath.Abs(resolved)
	if err != nil {
		return nil, fmt.Errorf("resolve absolute object store root: %w", err)
	}
	if err := os.Chmod(absolute, 0o700); err != nil {
		return nil, fmt.Errorf("secure object store root: %w", err)
	}
	return &fileStore{root: absolute}, nil
}

func (s *fileStore) objectPath(key string, createParents bool) (string, error) {
	if err := validateKey(key); err != nil {
		return "", err
	}
	current := s.root
	segments := strings.Split(filepath.FromSlash(key), string(filepath.Separator))
	for index, segment := range segments {
		current = filepath.Join(current, segment)
		info, err := os.Lstat(current)
		last := index == len(segments)-1
		if errors.Is(err, os.ErrNotExist) {
			if last {
				return current, nil
			}
			if !createParents {
				return "", ErrNotFound
			}
			if err := os.Mkdir(current, 0o700); err != nil && !errors.Is(err, os.ErrExist) {
				return "", fmt.Errorf("create object parent: %w", err)
			}
			continue
		}
		if err != nil {
			return "", fmt.Errorf("inspect object path: %w", err)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return "", fmt.Errorf("object path contains a symbolic link")
		}
		if !last && !info.IsDir() {
			return "", fmt.Errorf("object parent is not a directory")
		}
		if last && info.IsDir() {
			return "", fmt.Errorf("object path is a directory")
		}
	}
	return current, nil
}

func (s *fileStore) Put(ctx context.Context, input PutInput) error {
	if input.Body == nil || input.Size < 0 {
		return fmt.Errorf("invalid object body or size")
	}
	if _, err := hex.DecodeString(input.SHA256); err != nil || len(input.SHA256) != sha256.Size*2 {
		return fmt.Errorf("invalid object SHA-256")
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	target, err := s.objectPath(input.Key, true)
	if err != nil {
		return err
	}
	parent := filepath.Dir(target)
	temp, err := os.CreateTemp(parent, ".upload-*")
	if err != nil {
		return fmt.Errorf("create temporary object: %w", err)
	}
	tempName := temp.Name()
	defer func() {
		_ = temp.Close()
		_ = os.Remove(tempName)
	}()

	hasher := sha256.New()
	written, copyErr := io.Copy(io.MultiWriter(temp, hasher), input.Body)
	if copyErr != nil {
		return fmt.Errorf("write object: %w", copyErr)
	}
	if written != input.Size {
		return fmt.Errorf("object size mismatch: got %d, want %d", written, input.Size)
	}
	if got := hex.EncodeToString(hasher.Sum(nil)); !strings.EqualFold(got, input.SHA256) {
		return fmt.Errorf("object SHA-256 mismatch")
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := temp.Sync(); err != nil {
		return fmt.Errorf("sync object: %w", err)
	}
	if err := temp.Chmod(0o600); err != nil {
		return fmt.Errorf("secure object: %w", err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("close object: %w", err)
	}
	if err := os.Rename(tempName, target); err != nil {
		return fmt.Errorf("publish object: %w", err)
	}
	return nil
}

func (s *fileStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	target, err := s.objectPath(key, false)
	if err != nil {
		return nil, err
	}
	file, err := os.Open(target)
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("open object: %w", err)
	}
	return file, nil
}

func (s *fileStore) Delete(ctx context.Context, key string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	target, err := s.objectPath(key, false)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := os.Remove(target); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("delete object: %w", err)
	}
	return nil
}
