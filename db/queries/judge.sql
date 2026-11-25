-- name: MarkExhaustedSubmissions :execrows
UPDATE submissions
SET status = 'FINISHED',
    verdict = 'SE',
    finished_at = now(),
    lease_until = NULL
WHERE status = 'JUDGING'
  AND lease_until < now()
  AND attempt_count >= sqlc.arg(max_attempts)::int;

-- name: ClaimSubmission :one
WITH candidate AS (
    SELECT s.id, s.problem_id
    FROM submissions s
    WHERE (s.status = 'PENDING' OR (s.status = 'JUDGING' AND s.lease_until < now()))
      AND s.attempt_count < sqlc.arg(max_attempts)::int
    ORDER BY s.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
UPDATE submissions s
SET status = 'JUDGING',
    claim_token = gen_random_uuid(),
    lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int),
    attempt_count = s.attempt_count + 1
FROM candidate c
JOIN problems p ON p.id = c.problem_id
WHERE s.id = c.id
RETURNING
    s.id,
    s.problem_id,
    s.language,
    s.source_code,
    s.attempt_count,
    s.claim_token,
    p.time_limit_ms,
    p.memory_limit_mb;

-- name: ListTestCasesForJudge :many
SELECT ordinal, input_text, expected_output_text
FROM test_cases
WHERE problem_id = sqlc.arg(problem_id)
ORDER BY ordinal;

-- name: ExtendSubmissionLease :execrows
UPDATE submissions
SET lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int)
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status = 'JUDGING';

-- name: FinishSubmission :execrows
UPDATE submissions
SET status = 'FINISHED',
    verdict = sqlc.arg(verdict),
    passed_count = sqlc.arg(passed_count),
    total_count = sqlc.arg(total_count),
    time_ms = sqlc.narg(time_ms),
    memory_kb = sqlc.narg(memory_kb),
    compile_log = sqlc.narg(compile_log),
    finished_at = now(),
    lease_until = NULL
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status = 'JUDGING';
