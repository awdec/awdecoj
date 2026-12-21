package store_test

import (
	"context"
	"testing"

	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func TestPostgresListProblemsTagIntersection(t *testing.T) {
	ctx := context.Background()
	env := newV05Env(t, nil)
	_, err := env.pool.Exec(ctx, `
UPDATE problems
SET title = 'v101 release ' || code,
    tags = CASE code
        WHEN 'P1001' THEN ARRAY['v101a', 'v101b']
        WHEN 'P1002' THEN ARRAY['v101a']
        WHEN 'P1003' THEN ARRAY['v101b', 'v101c']
        WHEN 'P1004' THEN ARRAY['v101a', 'v101b']
        WHEN 'P1005' THEN ARRAY['v101a', 'v101a', 'v101b']
    END,
    published = code <> 'P1004',
    visibility = CASE WHEN code = 'P1004' THEN 'ARCHIVED' ELSE 'PUBLIC' END
WHERE code IN ('P1001', 'P1002', 'P1003', 'P1004', 'P1005')
`)
	if err != nil {
		t.Fatal(err)
	}

	list := func(tags []string, page, pageSize int) store.ListProblemsResult {
		t.Helper()
		result, err := env.apiStore.ListProblems(ctx, store.ListProblemsParams{
			Query: "v101 release", Tags: tags, Page: page, PageSize: pageSize, UserID: env.adminID,
		})
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	codes := func(result store.ListProblemsResult) []string {
		items := make([]string, 0, len(result.Items))
		for _, item := range result.Items {
			items = append(items, item.Code)
		}
		return items
	}
	assertCodes := func(result store.ListProblemsResult, want ...string) {
		t.Helper()
		got := codes(result)
		if len(got) != len(want) {
			t.Fatalf("codes = %v, want %v (total %d)", got, want, result.Total)
		}
		for i := range want {
			if got[i] != want[i] {
				t.Fatalf("codes = %v, want %v", got, want)
			}
		}
	}

	for _, tags := range [][]string{nil, {}} {
		result := list(tags, 1, 50)
		if result.Total != 4 {
			t.Fatalf("unfiltered total = %d, want 4", result.Total)
		}
		assertCodes(result, "P1001", "P1002", "P1003", "P1005")
		if result.TagCounts["v101a"] != 3 || result.TagCounts["v101b"] != 3 || result.TagCounts["v101c"] != 1 {
			t.Fatalf("tag counts = %v, want distinct public problem counts", result.TagCounts)
		}
	}

	for _, tags := range [][]string{{"v101a", "v101b"}, {"v101a", "v101a", "v101b"}} {
		result := list(tags, 1, 50)
		if result.Total != 2 {
			t.Fatalf("intersection total = %d, want 2 for %v", result.Total, tags)
		}
		assertCodes(result, "P1001", "P1005")
	}

	first := list([]string{"v101a", "v101b"}, 1, 1)
	second := list([]string{"v101a", "v101b"}, 2, 1)
	if first.Total != 2 || second.Total != 2 {
		t.Fatalf("paginated totals = %d, %d, want 2, 2", first.Total, second.Total)
	}
	assertCodes(first, "P1001")
	assertCodes(second, "P1005")

	assertCodes(list([]string{"v101c"}, 1, 50), "P1003")
	empty := list([]string{"v101-missing"}, 1, 50)
	if empty.Total != 0 || len(empty.Items) != 0 {
		t.Fatalf("missing tag result = total %d, items %v", empty.Total, codes(empty))
	}
}
