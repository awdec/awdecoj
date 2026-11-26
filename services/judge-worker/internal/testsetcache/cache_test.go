package testsetcache

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/awdec/modern-oj/internal/testset"
)

type memoryStore struct {
	mu      sync.Mutex
	data    map[string][]byte
	gets    atomic.Int64
	getWait time.Duration
}

func (s *memoryStore) Put(context.Context, objstore.PutInput) error {
	return errors.New("not implemented")
}

func (s *memoryStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	s.gets.Add(1)
	if s.getWait > 0 {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(s.getWait):
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	data, ok := s.data[key]
	if !ok {
		return nil, objstore.ErrNotFound
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}

func (s *memoryStore) Delete(context.Context, string) error {
	return nil
}

func makeCachedArchive(t *testing.T) testset.Archive {
	t.Helper()
	archive, err := testset.BuildArchive([]testset.Case{
		{Ordinal: 1, IsSample: true, Input: "1 2\n", Output: "3\n"},
		{Ordinal: 2, Input: "10 20\n", Output: "30\n"},
	})
	if err != nil {
		t.Fatal(err)
	}
	return archive
}

func cacheParams(id uuid.UUID, archive testset.Archive) Params {
	params := Params{
		TestSetID: id, ArchiveSHA256: archive.SHA256, StorageKey: "testsets/" + id.String() + "/archive.zip",
	}
	for index, item := range archive.Cases {
		params.Manifests = append(params.Manifests, Manifest{
			Ordinal: item.Ordinal, IsSample: index == 0,
			InputSHA256: item.InputSHA256, OutputSHA256: item.OutputSHA256,
		})
	}
	return params
}

func newMemoryStore(params Params, data []byte) *memoryStore {
	return &memoryStore{data: map[string][]byte{params.StorageKey: data}}
}

func TestCacheConcurrentLoadDownloadsOnce(t *testing.T) {
	archive := makeCachedArchive(t)
	params := cacheParams(uuid.New(), archive)
	objects := newMemoryStore(params, archive.Data)
	objects.getWait = 30 * time.Millisecond
	cache, err := New(t.TempDir(), objects, 1<<20)
	if err != nil {
		t.Fatal(err)
	}

	const workers = 8
	var wait sync.WaitGroup
	errs := make([]error, workers)
	for index := range workers {
		wait.Add(1)
		go func() {
			defer wait.Done()
			cached, err := cache.Load(context.Background(), params)
			if err != nil {
				errs[index] = err
				return
			}
			defer cached.Release()
			if len(cached.Cases) != 2 || !cached.Cases[0].IsSample || cached.Cases[1].IsSample {
				errs[index] = errors.New("sample metadata mismatch")
			}
			if cached.Cases[0].Input != "1 2\n" || cached.Cases[1].Output != "30\n" {
				errs[index] = errors.New("case content mismatch")
			}
		}()
	}
	wait.Wait()
	for _, err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	if got := objects.gets.Load(); got != 1 {
		t.Fatalf("downloads = %d, want 1", got)
	}
	rootInfo, err := os.Stat(cache.root)
	if err != nil {
		t.Fatal(err)
	}
	if rootInfo.Mode().Perm() != 0o700 {
		t.Fatalf("cache root mode = %o", rootInfo.Mode().Perm())
	}
	fileInfo, err := os.Stat(filepath.Join(cache.path(cache.key(params)), "cases", "0001.in"))
	if err != nil {
		t.Fatal(err)
	}
	if fileInfo.Mode().Perm() != 0o600 {
		t.Fatalf("case file mode = %o", fileInfo.Mode().Perm())
	}
}

func TestCachePersistsAcrossInstancesAndRepairsCorruption(t *testing.T) {
	archive := makeCachedArchive(t)
	params := cacheParams(uuid.New(), archive)
	objects := newMemoryStore(params, archive.Data)
	root := t.TempDir()
	first, err := New(root, objects, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	cached, err := first.Load(context.Background(), params)
	if err != nil {
		t.Fatal(err)
	}
	cached.Release()

	second, err := New(root, objects, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	cached, err = second.Load(context.Background(), params)
	if err != nil {
		t.Fatal(err)
	}
	cached.Release()
	if got := objects.gets.Load(); got != 1 {
		t.Fatalf("downloads after restart = %d, want 1", got)
	}

	inputPath := filepath.Join(second.path(second.key(params)), "cases", "0001.in")
	if err := os.WriteFile(inputPath, []byte("tampered"), 0o600); err != nil {
		t.Fatal(err)
	}
	cached, err = second.Load(context.Background(), params)
	if err != nil {
		t.Fatalf("load repaired cache: %v", err)
	}
	defer cached.Release()
	if cached.Cases[0].Input != "1 2\n" {
		t.Fatalf("repaired input = %q", cached.Cases[0].Input)
	}
	if got := objects.gets.Load(); got != 2 {
		t.Fatalf("downloads after corruption = %d, want 2", got)
	}
}

func TestCacheRejectsArchiveAndManifestMismatch(t *testing.T) {
	archive := makeCachedArchive(t)
	t.Run("archive hash", func(t *testing.T) {
		params := cacheParams(uuid.New(), archive)
		params.ArchiveSHA256 = strings.Repeat("0", 64)
		objects := newMemoryStore(params, archive.Data)
		cache, err := New(t.TempDir(), objects, 1<<20)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := cache.Load(context.Background(), params); err == nil {
			t.Fatal("archive with wrong expected hash accepted")
		}
	})
	t.Run("manifest hash", func(t *testing.T) {
		params := cacheParams(uuid.New(), archive)
		params.Manifests[0].InputSHA256 = strings.Repeat("0", 64)
		objects := newMemoryStore(params, archive.Data)
		cache, err := New(t.TempDir(), objects, 1<<20)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := cache.Load(context.Background(), params); err == nil {
			t.Fatal("archive with mismatched manifest accepted")
		}
	})
}

func TestCacheLRUEvictsIdleEntries(t *testing.T) {
	archive := makeCachedArchive(t)
	paramsA := cacheParams(uuid.New(), archive)
	paramsB := cacheParams(uuid.New(), archive)
	paramsC := cacheParams(uuid.New(), archive)
	objects := newMemoryStore(paramsA, archive.Data)
	objects.data[paramsB.StorageKey] = archive.Data
	objects.data[paramsC.StorageKey] = archive.Data
	cache, err := New(t.TempDir(), objects, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	cachedA, err := cache.Load(ctx, paramsA)
	if err != nil {
		t.Fatal(err)
	}
	cachedA.Release()
	cache.maxBytes = cache.entries[cache.key(paramsA)].size

	cachedB, err := cache.Load(ctx, paramsB)
	if err != nil {
		t.Fatal(err)
	}
	cachedB.Release()
	if _, err := os.Stat(cache.path(cache.key(paramsA))); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("oldest cache entry was not evicted: %v", err)
	}

	cachedC, err := cache.Load(ctx, paramsC)
	if err != nil {
		t.Fatal(err)
	}
	cachedC.Release()
	if _, err := os.Stat(cache.path(cache.key(paramsB))); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("second oldest cache entry was not evicted: %v", err)
	}
}

func TestCacheDoesNotEvictInUseEntry(t *testing.T) {
	archive := makeCachedArchive(t)
	paramsA := cacheParams(uuid.New(), archive)
	paramsB := cacheParams(uuid.New(), archive)
	objects := newMemoryStore(paramsA, archive.Data)
	objects.data[paramsB.StorageKey] = archive.Data
	cache, err := New(t.TempDir(), objects, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	cachedA, err := cache.Load(ctx, paramsA)
	if err != nil {
		t.Fatal(err)
	}
	cache.maxBytes = cache.entries[cache.key(paramsA)].size
	cachedB, err := cache.Load(ctx, paramsB)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(cache.path(cache.key(paramsA))); err != nil {
		t.Fatalf("in-use entry was evicted: %v", err)
	}
	cachedB.Release()
	cachedA.Release()
}

func TestCacheRejectsEntryLargerThanCapacity(t *testing.T) {
	archive := makeCachedArchive(t)
	params := cacheParams(uuid.New(), archive)
	objects := newMemoryStore(params, archive.Data)
	cache, err := New(t.TempDir(), objects, 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := cache.Load(context.Background(), params); err == nil {
		t.Fatal("oversized cache entry accepted")
	}
	if _, err := os.Stat(cache.path(cache.key(params))); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("oversized entry was published: %v", err)
	}
}
