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

	// 仅标记 P1001（公开）和 P1004（归档）为已通过，P1002 为未通过，验证筛选、分页与归档排除口径。
	_, err = env.pool.Exec(ctx, `
INSERT INTO submissions (user_id, session_token_hash, problem_id, language, source_code, status, verdict)
SELECT $1, 'v101-test-session-' || p.code, p.id, 'cpp20', 'int main(){}', 'FINISHED',
       CASE p.code WHEN 'P1002' THEN 'WA' ELSE 'AC' END
FROM problems p
WHERE p.code IN ('P1001', 'P1002', 'P1004')
`, env.adminID)
	if err != nil {
		t.Fatal(err)
	}

	for _, tags := range [][]string{nil, {}} {
		result := list(tags, 1, 50)
		if result.Total != 4 {
			t.Fatalf("unfiltered total = %d, want 4", result.Total)
		}
		if result.SolvedCount != 1 {
			t.Fatalf("unfiltered solvedCount = %d, want 1", result.SolvedCount)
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
		if result.SolvedCount != 1 {
			t.Fatalf("intersection solvedCount = %d, want 1 for %v", result.SolvedCount, tags)
		}
		assertCodes(result, "P1001", "P1005")
	}

	first := list([]string{"v101a", "v101b"}, 1, 1)
	second := list([]string{"v101a", "v101b"}, 2, 1)
	if first.Total != 2 || second.Total != 2 {
		t.Fatalf("paginated totals = %d, %d, want 2, 2", first.Total, second.Total)
	}
	if first.SolvedCount != 1 || second.SolvedCount != 1 {
		t.Fatalf("paginated solvedCounts = %d, %d, want 1, 1", first.SolvedCount, second.SolvedCount)
	}
	assertCodes(first, "P1001")
	assertCodes(second, "P1005")

	onlyUnsolved := list([]string{"v101c"}, 1, 50)
	assertCodes(onlyUnsolved, "P1003")
	if onlyUnsolved.SolvedCount != 0 {
		t.Fatalf("unsolved tag solvedCount = %d, want 0", onlyUnsolved.SolvedCount)
	}
	empty := list([]string{"v101-missing"}, 1, 50)
	if empty.Total != 0 || empty.SolvedCount != 0 || len(empty.Items) != 0 {
		t.Fatalf("missing tag result = total %d, solved %d, items %v", empty.Total, empty.SolvedCount, codes(empty))
	}
}
