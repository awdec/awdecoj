-- name: CreateSubmission :one
INSERT INTO submissions (
    problem_id,
    language,
    source_code,
    session_token_hash,
    status,
    total_count
)
VALUES (
    sqlc.arg(problem_id),
    sqlc.arg(language),
    sqlc.arg(source_code),
    sqlc.arg(session_token_hash),
    'PENDING',
    (SELECT count(*)::int FROM test_cases WHERE problem_id = sqlc.arg(problem_id))
)
RETURNING id, status, total_count, created_at;

-- name: GetSubmissionForSession :one
SELECT
    s.id,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.source_code,
    s.status,
    s.verdict,
    s.passed_count,
    s.total_count,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
WHERE s.id = sqlc.arg(id) AND s.session_token_hash = sqlc.arg(session_token_hash);
