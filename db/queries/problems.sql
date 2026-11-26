-- name: ListProblems :many
SELECT
    p.id,
    p.code,
    p.slug,
    p.title,
    p.difficulty,
    p.tags,
    p.time_limit_ms,
    p.memory_limit_mb,
    (SELECT count(*)::int FROM test_cases tc WHERE tc.problem_id = p.id AND tc.is_sample) AS sample_count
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
    id,
    code,
    slug,
    title,
    difficulty,
    tags,
    statement_md,
    time_limit_ms,
    memory_limit_mb
FROM problems
WHERE slug = sqlc.arg(slug)
  AND published = TRUE
  AND visibility = 'PUBLIC';

-- name: GetPublishedProblemByID :one
SELECT id, code, slug, title
FROM problems
WHERE id = sqlc.arg(id)
  AND published = TRUE
  AND visibility = 'PUBLIC';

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
