-- name: MarkExhaustedSubmissions :execrows
UPDATE submissions
SET status = 'FINISHED',
    verdict = 'SE',
    finished_at = now(),
    lease_until = NULL
WHERE status IN ('COMPILING', 'RUNNING', 'JUDGING')
  AND lease_until < now()
  AND attempt_count >= sqlc.arg(max_attempts)::int;

-- name: ClaimSubmission :one
WITH candidate AS (
    SELECT
        s.id,
        s.problem_id,
        COALESCE(pv.time_limit_ms, p.time_limit_ms)::int AS time_limit_ms,
        (CASE WHEN pv.id IS NOT NULL THEN GREATEST(1, pv.memory_limit_kb / 1024) ELSE p.memory_limit_mb END)::int AS memory_limit_mb,
        ts.id AS testset_id,
        ts.archive_sha256,
        ts.storage_key
    FROM submissions s
    JOIN problems p ON p.id = s.problem_id
    LEFT JOIN problem_versions pv ON pv.id = COALESCE(s.problem_version_id, p.active_version_id)
    JOIN test_sets ts ON ts.id = COALESCE(s.testset_id, p.active_testset_id)
        AND ts.status = 'READY'
    WHERE (s.status = 'PENDING' OR (s.status IN ('COMPILING', 'RUNNING', 'JUDGING') AND s.lease_until < now()))
      AND s.attempt_count < sqlc.arg(max_attempts)::int
    ORDER BY s.created_at
    FOR UPDATE OF s SKIP LOCKED
    LIMIT 1
)
UPDATE submissions s
SET status = 'COMPILING',
    current_case = 0,
    claim_token = gen_random_uuid(),
    lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int),
    attempt_count = s.attempt_count + 1
FROM candidate c
WHERE s.id = c.id
RETURNING
    s.id,
    s.problem_id,
    s.language,
    s.source_code,
    s.total_count,
    s.attempt_count,
    s.claim_token,
    c.time_limit_ms,
    c.memory_limit_mb,
    c.testset_id,
    c.archive_sha256,
    c.storage_key;

-- name: UpdateSubmissionStage :execrows
UPDATE submissions
SET status = sqlc.arg(status),
    current_case = sqlc.arg(current_case)
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status IN ('COMPILING', 'RUNNING', 'JUDGING');

-- name: ExtendSubmissionLease :execrows
UPDATE submissions
SET lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int)
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status IN ('COMPILING', 'RUNNING', 'JUDGING');

-- name: DeleteSubmissionTestResults :exec
DELETE FROM submission_test_results
WHERE submission_id = sqlc.arg(submission_id);

-- name: InsertSubmissionTestResult :exec
INSERT INTO submission_test_results (
    submission_id,
    ordinal,
    is_sample,
    verdict,
    time_ms,
    memory_kb
)
VALUES (
    sqlc.arg(submission_id),
    sqlc.arg(ordinal),
    sqlc.arg(is_sample),
    sqlc.arg(verdict),
    sqlc.arg(time_ms),
    sqlc.arg(memory_kb)
);

-- name: FinishSubmission :execrows
UPDATE submissions
SET status = 'FINISHED',
    verdict = sqlc.arg(verdict),
    passed_count = sqlc.arg(passed_count),
    total_count = sqlc.arg(total_count),
    current_case = sqlc.arg(total_count),
    time_ms = sqlc.narg(time_ms),
    memory_kb = sqlc.narg(memory_kb),
    compile_log = sqlc.narg(compile_log),
    judge_env_version = sqlc.narg(judge_env_version),
    finished_at = now(),
    lease_until = NULL
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status IN ('COMPILING', 'RUNNING', 'JUDGING');

-- name: CountSubmissionsByStatus :many
SELECT status, count(*)::bigint AS count
FROM submissions
GROUP BY status;

-- name: DeleteExpiredSampleRuns :exec
DELETE FROM sample_runs
WHERE created_at < now() - interval '1 hour';

-- name: ClaimSampleRun :one
WITH candidate AS (
    SELECT sr.id, sr.problem_id
    FROM sample_runs sr
    WHERE sr.status = 'PENDING'
       OR (sr.status = 'RUNNING' AND sr.lease_until < now())
    ORDER BY sr.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
UPDATE sample_runs sr
SET status = 'RUNNING',
    claim_token = gen_random_uuid(),
    lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int)
FROM candidate c
JOIN problems p ON p.id = c.problem_id
WHERE sr.id = c.id
RETURNING
    sr.id,
    sr.problem_id,
    sr.language,
    sr.source_code,
    sr.custom_input,
    sr.claim_token,
    p.time_limit_ms,
    p.memory_limit_mb;

-- name: GetActiveTestSetForJudge :one
SELECT ts.id, ts.archive_sha256, ts.storage_key
FROM problems p
JOIN test_sets ts ON ts.id = p.active_testset_id AND ts.status = 'READY'
WHERE p.id = sqlc.arg(problem_id);

-- name: FinishSampleRun :execrows
UPDATE sample_runs
SET status = 'FINISHED',
    verdict = sqlc.arg(verdict),
    compile_log = sqlc.narg(compile_log),
    results_json = sqlc.arg(results_json),
    finished_at = now(),
    lease_until = NULL
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status = 'RUNNING';

-- name: ClaimSolutionVerification :one
WITH candidate AS (
    SELECT sv.id, ts.archive_sha256, ts.storage_key
    FROM solution_verifications sv
    JOIN test_sets ts ON ts.id = sv.testset_id AND ts.status = 'READY'
    WHERE sv.status = 'PENDING'
       OR (sv.status = 'RUNNING' AND sv.lease_until < now())
    ORDER BY sv.created_at
    FOR UPDATE OF sv SKIP LOCKED
    LIMIT 1
)
UPDATE solution_verifications sv
SET status = 'RUNNING',
    claim_token = gen_random_uuid(),
    lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int)
FROM candidate c
WHERE sv.id = c.id
RETURNING
    sv.id,
    sv.problem_id,
    sv.testset_id,
    sv.language,
    sv.source_code,
    sv.time_limit_ms,
    sv.memory_limit_mb,
    sv.claim_token,
    c.archive_sha256,
    c.storage_key;

-- name: ExtendSolutionVerificationLease :execrows
UPDATE solution_verifications
SET lease_until = now() + make_interval(secs => sqlc.arg(lease_seconds)::int)
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status = 'RUNNING';

-- name: FinishSolutionVerification :execrows
UPDATE solution_verifications
SET status = 'FINISHED',
    verdict = sqlc.arg(verdict),
    passed_count = sqlc.arg(passed_count),
    total_count = sqlc.arg(total_count),
    max_time_ms = sqlc.narg(max_time_ms),
    max_memory_kb = sqlc.narg(max_memory_kb),
    compile_log = sqlc.narg(compile_log),
    judge_env_version = sqlc.narg(judge_env_version),
    results_json = sqlc.arg(results_json),
    finished_at = now(),
    lease_until = NULL
WHERE id = sqlc.arg(id)
  AND claim_token = sqlc.arg(claim_token)
  AND status = 'RUNNING';
