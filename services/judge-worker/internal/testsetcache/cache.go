// Package testsetcache maintains a content-addressed local cache of judge test sets.
package testsetcache

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/singleflight"

	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/testset"
)

type Manifest struct {
	Ordinal      int32
	IsSample     bool
	InputSHA256  string
	OutputSHA256 string
}

type Params struct {
	TestSetID     uuid.UUID
	ArchiveSHA256 string
	StorageKey    string
	Manifests     []Manifest
}

type Case struct {
	Ordinal  int32
	IsSample bool
	Input    string
	Output   string
}

type CachedTestSet struct {
	Cases []Case

	once    sync.Once
	release func()
}

func (s *CachedTestSet) Release() {
	if s == nil {
		return
	}
	s.once.Do(func() {
		if s.release != nil {
			s.release()
		}
	})
}

type entry struct {
	path     string
	cases    []Case
	size     int64
	refs     int
	loaded   bool
	lastUsed time.Time
}

type Cache struct {
	root     string
	objects  objstore.Store
	maxBytes int64
	group    singleflight.Group

	mu      sync.Mutex
	entries map[string]*entry
}

func New(root string, objects objstore.Store, maxBytes int64) (*Cache, error) {
	if objects == nil || maxBytes <= 0 {
		return nil, fmt.Errorf("object store and positive cache capacity are required")
	}
	if err := os.MkdirAll(root, 0o700); err != nil {
		return nil, fmt.Errorf("create test-set cache root: %w", err)
	}
	absolute, err := filepath.Abs(root)
	if err != nil {
		return nil, fmt.Errorf("resolve test-set cache root: %w", err)
	}
	if err := os.Chmod(absolute, 0o700); err != nil {
		return nil, fmt.Errorf("secure test-set cache root: %w", err)
	}
	return &Cache{root: absolute, objects: objects, maxBytes: maxBytes, entries: make(map[string]*entry)}, nil
}

func (c *Cache) Load(ctx context.Context, params Params) (*CachedTestSet, error) {
	if err := validateParams(params); err != nil {
		return nil, err
	}
	key := c.key(params)
	c.acquire(key)
	handle := &CachedTestSet{release: func() { c.release(key) }}
	_, err, _ := c.group.Do(key, func() (any, error) {
		return nil, c.ensureLoaded(ctx, params, key)
	})
	c.mu.Lock()
	item := c.entries[key]
	if err == nil && item != nil && item.loaded {
		handle.Cases = item.cases
	}
	c.mu.Unlock()
	if err != nil {
		handle.Release()
		return nil, err
	}
	if handle.Cases == nil {
		handle.Release()
		return nil, fmt.Errorf("test-set cache entry %s is unavailable", params.TestSetID)
	}
	return handle, nil
}

func (c *Cache) ensureLoaded(ctx context.Context, params Params, key string) error {
	if cases, size, err := c.readReady(params, key); err == nil {
		c.install(key, cases, size)
		return nil
	}
	cases, size, err := c.download(ctx, params, key)
	if err != nil {
		return err
	}
	c.install(key, cases, size)
	return nil
}

func (c *Cache) download(ctx context.Context, params Params, key string) ([]Case, int64, error) {
	reader, err := c.objects.Get(ctx, params.StorageKey)
	if err != nil {
		return nil, 0, fmt.Errorf("download test set %s: %w", params.TestSetID, err)
	}
	data, readErr := io.ReadAll(io.LimitReader(reader, testset.MaxArchiveBytes+1))
	closeErr := reader.Close()
	if readErr != nil {
		return nil, 0, fmt.Errorf("read test set %s: %w", params.TestSetID, readErr)
	}
	if closeErr != nil {
		return nil, 0, fmt.Errorf("close test set %s download: %w", params.TestSetID, closeErr)
	}
	if len(data) > testset.MaxArchiveBytes {
		return nil, 0, fmt.Errorf("test set %s exceeds archive limit", params.TestSetID)
	}
	if digestBytes(data) != params.ArchiveSHA256 {
		return nil, 0, fmt.Errorf("test set %s archive SHA-256 mismatch", params.TestSetID)
	}
	archive, err := testset.ParseZIP(bytes.NewReader(data))
	if err != nil {
		return nil, 0, fmt.Errorf("parse test set %s: %w", params.TestSetID, err)
	}
	cases, err := matchManifests(archive, params.Manifests)
	if err != nil {
		return nil, 0, err
	}
	size := int64(len(data)) + sha256.Size*2
	for _, item := range cases {
		size += int64(len(item.Input)) + int64(len(item.Output))
	}
	if size > c.maxBytes {
		return nil, 0, fmt.Errorf("test set %s requires %d bytes, exceeds cache capacity", params.TestSetID, size)
	}

	staging, err := os.MkdirTemp(c.root, ".staging-*")
	if err != nil {
		return nil, 0, fmt.Errorf("create cache staging directory: %w", err)
	}
	defer os.RemoveAll(staging)
	if err := os.Chmod(staging, 0o700); err != nil {
		return nil, 0, err
	}
	if err := os.Mkdir(filepath.Join(staging, "cases"), 0o700); err != nil {
		return nil, 0, err
	}
	if err := writePrivateFile(filepath.Join(staging, "archive.zip"), data); err != nil {
		return nil, 0, err
	}
	for _, item := range cases {
		base := fmt.Sprintf("%04d", item.Ordinal)
		if err := writePrivateFile(filepath.Join(staging, "cases", base+".in"), []byte(item.Input)); err != nil {
			return nil, 0, err
		}
		if err := writePrivateFile(filepath.Join(staging, "cases", base+".out"), []byte(item.Output)); err != nil {
			return nil, 0, err
		}
	}
	if err := writePrivateFile(filepath.Join(staging, ".ready"), []byte(params.ArchiveSHA256)); err != nil {
		return nil, 0, err
	}

	finalPath := c.path(key)
	if err := os.Rename(staging, finalPath); err != nil {
		if existingCases, existingSize, readyErr := c.readReady(params, key); readyErr == nil {
			return existingCases, existingSize, nil
		}
		if removeErr := os.RemoveAll(finalPath); removeErr != nil {
			return nil, 0, fmt.Errorf("replace invalid cache entry: %w", removeErr)
		}
		if retryErr := os.Rename(staging, finalPath); retryErr != nil {
			return nil, 0, fmt.Errorf("publish cache entry: %w", retryErr)
		}
	}
	size, err = diskUsage(finalPath)
	if err != nil {
		return nil, 0, err
	}
	return cases, size, nil
}

func (c *Cache) readReady(params Params, key string) ([]Case, int64, error) {
	directory := c.path(key)
	ready, err := readFileLimited(filepath.Join(directory, ".ready"), sha256.Size*2)
	if err != nil || string(ready) != params.ArchiveSHA256 {
		return nil, 0, fmt.Errorf("cache entry is not ready")
	}
	data, err := readFileLimited(filepath.Join(directory, "archive.zip"), testset.MaxArchiveBytes)
	if err != nil {
		return nil, 0, err
	}
	if len(data) > testset.MaxArchiveBytes || digestBytes(data) != params.ArchiveSHA256 {
		return nil, 0, fmt.Errorf("cached archive digest mismatch")
	}
	archive, err := testset.ParseZIP(bytes.NewReader(data))
	if err != nil {
		return nil, 0, err
	}
	cases, err := matchManifests(archive, params.Manifests)
	if err != nil {
		return nil, 0, err
	}
	for _, item := range cases {
		base := fmt.Sprintf("%04d", item.Ordinal)
		input, err := readFileLimited(filepath.Join(directory, "cases", base+".in"), int64(len(item.Input)))
		if err != nil {
			return nil, 0, err
		}
		output, err := readFileLimited(filepath.Join(directory, "cases", base+".out"), int64(len(item.Output)))
		if err != nil {
			return nil, 0, err
		}
		if string(input) != item.Input || string(output) != item.Output {
			return nil, 0, fmt.Errorf("cached case %d content mismatch", item.Ordinal)
		}
	}
	size, err := diskUsage(directory)
	if err != nil {
		return nil, 0, err
	}
	return cases, size, nil
}

func (c *Cache) acquire(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	item := c.entries[key]
	if item == nil {
		item = &entry{path: c.path(key)}
		c.entries[key] = item
	}
	item.refs++
	item.lastUsed = time.Now()
}

func (c *Cache) install(key string, cases []Case, size int64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	item := c.entries[key]
	if item == nil {
		item = &entry{path: c.path(key)}
		c.entries[key] = item
	}
	item.cases = cases
	item.size = size
	item.loaded = true
	item.lastUsed = time.Now()
	_ = os.Chtimes(item.path, time.Now(), time.Now())
	c.cleanupLocked(key)
}

func (c *Cache) release(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	item := c.entries[key]
	if item != nil {
		if item.refs > 0 {
			item.refs--
		}
		item.lastUsed = time.Now()
		if item.refs == 0 && !item.loaded {
			delete(c.entries, key)
		}
	}
	c.cleanupLocked("")
}

func (c *Cache) cleanupLocked(exclude string) {
	directories, err := os.ReadDir(c.root)
	if err != nil {
		return
	}
	type usage struct {
		key      string
		path     string
		size     int64
		lastUsed time.Time
	}
	var total int64
	var candidates []usage
	for _, directory := range directories {
		if !directory.IsDir() || strings.HasPrefix(directory.Name(), ".") {
			continue
		}
		key := directory.Name()
		path := c.path(key)
		size, err := diskUsage(path)
		if err != nil {
			continue
		}
		total += size
		item := c.entries[key]
		if key == exclude || (item != nil && item.refs > 0) {
			continue
		}
		lastUsed := directoryInfoTime(directory)
		if item != nil {
			lastUsed = item.lastUsed
		}
		candidates = append(candidates, usage{key: key, path: path, size: size, lastUsed: lastUsed})
	}
	if total <= c.maxBytes {
		return
	}
	sort.Slice(candidates, func(i, j int) bool { return candidates[i].lastUsed.Before(candidates[j].lastUsed) })
	for _, candidate := range candidates {
		if total <= c.maxBytes {
			break
		}
		if err := os.RemoveAll(candidate.path); err != nil {
			continue
		}
		total -= candidate.size
		delete(c.entries, candidate.key)
	}
}

func (c *Cache) key(params Params) string {
	return params.TestSetID.String() + "-" + params.ArchiveSHA256
}

func (c *Cache) path(key string) string {
	return filepath.Join(c.root, key)
}

func validateParams(params Params) error {
	if params.TestSetID == uuid.Nil || params.StorageKey == "" || len(params.Manifests) == 0 {
		return fmt.Errorf("test-set cache identity and manifests are required")
	}
	if len(params.ArchiveSHA256) != sha256.Size*2 {
		return fmt.Errorf("invalid test-set archive SHA-256")
	}
	if _, err := hex.DecodeString(params.ArchiveSHA256); err != nil {
		return fmt.Errorf("invalid test-set archive SHA-256")
	}
	return nil
}

func matchManifests(archive testset.Archive, manifests []Manifest) ([]Case, error) {
	if len(archive.Cases) != len(manifests) {
		return nil, fmt.Errorf("test-set case count does not match manifest")
	}
	cases := make([]Case, 0, len(manifests))
	for index, item := range archive.Cases {
		manifest := manifests[index]
		if item.Ordinal != manifest.Ordinal || item.InputSHA256 != manifest.InputSHA256 || item.OutputSHA256 != manifest.OutputSHA256 {
			return nil, fmt.Errorf("test-set case %d does not match manifest", item.Ordinal)
		}
		cases = append(cases, Case{
			Ordinal: item.Ordinal, IsSample: manifest.IsSample, Input: string(item.Input), Output: string(item.Output),
		})
	}
	return cases, nil
}

func readFileLimited(path string, maxBytes int64) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("cache file is not regular")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxBytes {
		return nil, fmt.Errorf("cache file exceeds expected size")
	}
	return data, nil
}

func writePrivateFile(path string, data []byte) error {
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := file.Write(data); err != nil {
		_ = file.Close()
		return err
	}
	return file.Close()
}

func diskUsage(root string) (int64, error) {
	var total int64
	if err := filepath.WalkDir(root, func(_ string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("cache contains symbolic link")
		}
		if entry.Type().IsRegular() {
			info, err := entry.Info()
			if err != nil {
				return err
			}
			total += info.Size()
		}
		return nil
	}); err != nil {
		return 0, err
	}
	return total, nil
}

func directoryInfoTime(entry os.DirEntry) time.Time {
	info, err := entry.Info()
	if err != nil {
		return time.Time{}
	}
	return info.ModTime()
}

func digestBytes(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
