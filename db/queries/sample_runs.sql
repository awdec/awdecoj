-- name: CreateSampleRun :one
INSERT INTO sample_runs (
    problem_id,
    session_token_hash,
    language,
    source_code,
    custom_input,
    status
)
VALUES (
    sqlc.arg(problem_id),
    sqlc.arg(session_token_hash),
    sqlc.arg(language),
    sqlc.arg(source_code),
    sqlc.narg(custom_input),
    'PENDING'
)
RETURNING id, status, created_at;

-- name: GetSampleRunForSession :one
SELECT
    id,
    problem_id,
    language,
    status,
    verdict,
    compile_log,
    results_json,
    created_at,
    finished_at
FROM sample_runs
WHERE id = sqlc.arg(id) AND session_token_hash = sqlc.arg(session_token_hash);
