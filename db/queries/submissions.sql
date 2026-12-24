-- name: CreateSubmission :one
INSERT INTO submissions (
    problem_id,
    language,
    judge_mode,
    source_code,
    session_token_hash,
    user_id,
    problem_version_id,
    testset_id,
    status,
    total_count
)
SELECT
    sqlc.arg(problem_id),
    sqlc.arg(language),
    COALESCE(NULLIF(sqlc.arg(judge_mode)::text, ''), 'icpc'),
    sqlc.arg(source_code),
    us.token_hash,
    us.user_id,
    (SELECT active_version_id FROM problems WHERE id = sqlc.arg(problem_id)),
    (SELECT active_testset_id FROM problems WHERE id = sqlc.arg(problem_id)),
    'PENDING',
    COALESCE((
        SELECT ts.case_count
        FROM problems p
        JOIN test_sets ts ON ts.id = p.active_testset_id
        WHERE p.id = sqlc.arg(problem_id)
    ), 0)
FROM user_sessions us
WHERE us.token_hash = sqlc.arg(session_token_hash)
  AND us.revoked_at IS NULL
  AND us.expires_at > now()
RETURNING id, status, total_count, created_at,
    (SELECT u.username FROM users u WHERE u.id = submissions.user_id) AS username;

-- name: GetSubmissionForSession :one
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.source_code,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.judge_env_version,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.id = sqlc.arg(id) AND s.session_token_hash = sqlc.arg(session_token_hash);

-- name: ListSubmissionTestResults :many
SELECT
    ordinal,
    is_sample,
    verdict,
    time_ms,
    memory_kb
FROM submission_test_results
WHERE submission_id = sqlc.arg(submission_id)
ORDER BY ordinal;

-- name: ListSubmissionsForSession :many
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.session_token_hash = sqlc.arg(session_token_hash)
  AND (sqlc.arg(problem_slug)::text = '' OR p.slug = sqlc.arg(problem_slug)::text)
  AND (
    sqlc.arg(problem_query)::text = ''
    OR UPPER(p.code) = UPPER(sqlc.arg(problem_query)::text)
  )
  AND (sqlc.arg(verdict)::text = '' OR s.verdict = sqlc.arg(verdict)::text)
  AND (sqlc.arg(language)::text = '' OR s.language = sqlc.arg(language)::text)
  AND (sqlc.arg(username)::text = '' OR u.username = sqlc.arg(username)::text)
ORDER BY s.created_at DESC, s.id DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountSubmissionsForSession :one
SELECT count(*)::int
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.session_token_hash = sqlc.arg(session_token_hash)
  AND (sqlc.arg(problem_slug)::text = '' OR p.slug = sqlc.arg(problem_slug)::text)
  AND (
    sqlc.arg(problem_query)::text = ''
    OR UPPER(p.code) = UPPER(sqlc.arg(problem_query)::text)
  )
  AND (sqlc.arg(verdict)::text = '' OR s.verdict = sqlc.arg(verdict)::text)
  AND (sqlc.arg(language)::text = '' OR s.language = sqlc.arg(language)::text)
  AND (sqlc.arg(username)::text = '' OR u.username = sqlc.arg(username)::text);

-- name: GetSubmissionByID :one
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.source_code,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.judge_env_version,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.id = sqlc.arg(id);

-- name: ListAllSubmissions :many
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE (sqlc.arg(problem_slug)::text = '' OR p.slug = sqlc.arg(problem_slug)::text)
  AND (
    sqlc.arg(problem_query)::text = ''
    OR UPPER(p.code) = UPPER(sqlc.arg(problem_query)::text)
  )
  AND (sqlc.arg(verdict)::text = '' OR s.verdict = sqlc.arg(verdict)::text)
  AND (sqlc.arg(language)::text = '' OR s.language = sqlc.arg(language)::text)
  AND (sqlc.arg(username)::text = '' OR u.username = sqlc.arg(username)::text)
ORDER BY s.created_at DESC, s.id DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountAllSubmissions :one
SELECT count(*)::int
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE (sqlc.arg(problem_slug)::text = '' OR p.slug = sqlc.arg(problem_slug)::text)
  AND (
    sqlc.arg(problem_query)::text = ''
    OR UPPER(p.code) = UPPER(sqlc.arg(problem_query)::text)
  )
  AND (sqlc.arg(verdict)::text = '' OR s.verdict = sqlc.arg(verdict)::text)
  AND (sqlc.arg(language)::text = '' OR s.language = sqlc.arg(language)::text)
  AND (sqlc.arg(username)::text = '' OR u.username = sqlc.arg(username)::text);
