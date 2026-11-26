-- name: ListProblems :many
SELECT
    p.id,
    p.code,
    p.slug,
    p.title,
    p.difficulty,
    p.tags,
    COALESCE(pv.time_limit_ms, p.time_limit_ms)::int AS time_limit_ms,
    (CASE WHEN pv.id IS NOT NULL THEN GREATEST(1, pv.memory_limit_kb / 1024) ELSE p.memory_limit_mb END)::int AS memory_limit_mb,
    (CASE
        WHEN p.active_testset_id IS NOT NULL THEN (
            SELECT count(*)::int FROM test_case_manifests tcm
            WHERE tcm.testset_id = p.active_testset_id AND tcm.is_sample = TRUE
        )
        ELSE (
            SELECT count(*)::int FROM test_cases tc
            WHERE tc.problem_id = p.id AND tc.is_sample = TRUE
        )
    END)::int AS sample_count
FROM problems p
LEFT JOIN problem_versions pv ON pv.id = p.active_version_id
WHERE p.published = TRUE
  AND p.visibility = 'PUBLIC'
  AND (
    sqlc.arg(query)::text = ''
    OR p.code ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.title ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.slug ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR EXISTS (
      SELECT 1 FROM unnest(p.tags) AS tag
      WHERE tag ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    )
  )
  AND (sqlc.arg(difficulty)::text = '' OR p.difficulty = sqlc.arg(difficulty)::text)
  AND (sqlc.arg(tag)::text = '' OR sqlc.arg(tag)::text = ANY(p.tags))
ORDER BY p.id
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountProblems :one
SELECT count(*)::int
FROM problems p
WHERE p.published = TRUE
  AND p.visibility = 'PUBLIC'
  AND (
    sqlc.arg(query)::text = ''
    OR p.code ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.title ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.slug ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR EXISTS (
      SELECT 1 FROM unnest(p.tags) AS tag
      WHERE tag ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    )
  )
  AND (sqlc.arg(difficulty)::text = '' OR p.difficulty = sqlc.arg(difficulty)::text)
  AND (sqlc.arg(tag)::text = '' OR sqlc.arg(tag)::text = ANY(p.tags));

-- name: ListProblemTags :many
SELECT tag::text AS tag
FROM problems p, unnest(p.tags) AS tag
WHERE p.published = TRUE
  AND p.visibility = 'PUBLIC'
GROUP BY tag
ORDER BY count(*) DESC, tag ASC;

-- name: CountProblemsByDifficulty :many
SELECT difficulty, count(*)::int AS count
FROM problems
WHERE published = TRUE
  AND visibility = 'PUBLIC'
GROUP BY difficulty;

-- name: GetPublishedProblemBySlug :one
SELECT
    p.id,
    p.code,
    p.slug,
    p.title,
    p.difficulty,
    p.tags,
    COALESCE(pv.statement_md, p.statement_md)::text AS statement_md,
    COALESCE(pv.time_limit_ms, p.time_limit_ms)::int AS time_limit_ms,
    (CASE WHEN pv.id IS NOT NULL THEN GREATEST(1, pv.memory_limit_kb / 1024) ELSE p.memory_limit_mb END)::int AS memory_limit_mb,
    p.active_testset_id
FROM problems p
LEFT JOIN problem_versions pv ON pv.id = p.active_version_id
WHERE p.slug = sqlc.arg(slug)
  AND p.published = TRUE
  AND p.visibility = 'PUBLIC';

-- name: GetPublishedProblemByID :one
SELECT id, code, slug, title
FROM problems
WHERE id = sqlc.arg(id)
  AND published = TRUE
  AND visibility = 'PUBLIC';

-- name: ListActiveSampleManifests :many
SELECT tcm.ordinal, tcm.input_object_key, tcm.output_object_key
FROM problems p
JOIN test_sets ts ON ts.id = p.active_testset_id AND ts.status = 'READY'
JOIN test_case_manifests tcm ON tcm.testset_id = ts.id AND tcm.is_sample = TRUE
WHERE p.id = sqlc.arg(problem_id)
ORDER BY tcm.ordinal;

-- name: ListSampleCases :many
SELECT ordinal, input_text, expected_output_text
FROM test_cases
WHERE problem_id = sqlc.arg(problem_id) AND is_sample = TRUE
ORDER BY ordinal;

-- name: CountTestCases :one
SELECT count(*)::int
FROM test_cases
WHERE problem_id = sqlc.arg(problem_id);

-- name: ListProblemProgressForSession :many
SELECT
    s.problem_id,
    bool_or(s.status = 'FINISHED' AND s.verdict = 'AC')::bool AS solved
FROM submissions s
WHERE s.session_token_hash = sqlc.arg(session_token_hash)
GROUP BY s.problem_id;
