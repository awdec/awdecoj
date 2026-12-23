-- name: InsertOutboxEvent :one
INSERT INTO outbox_events (topic, payload)
VALUES (sqlc.arg(topic), sqlc.arg(payload))
RETURNING id, topic, payload, created_at;

-- name: ClaimOutboxBatch :many
SELECT id, topic, payload, created_at
FROM outbox_events
WHERE published_at IS NULL
ORDER BY id ASC
FOR UPDATE SKIP LOCKED
LIMIT sqlc.arg(batch_limit)::int;

-- name: MarkOutboxPublished :exec
UPDATE outbox_events
SET published_at = now()
WHERE id = ANY(sqlc.arg(ids)::bigint[]);

-- name: DeletePublishedOutboxBefore :execrows
DELETE FROM outbox_events
WHERE published_at IS NOT NULL
  AND published_at < now() - make_interval(secs => sqlc.arg(retain_seconds)::int);

-- name: DetachSubmissionFromRejudgeBatch :execrows
UPDATE rejudge_batches
SET total_count = total_count - 1
WHERE id = sqlc.arg(id)
  AND total_count > 0;

-- name: LockSubmissionForAdmin :one
SELECT
    s.id,
    s.problem_id,
    s.status,
    s.verdict,
    s.passed_count,
    s.total_count,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.judge_env_version,
    s.testset_id,
    s.rejudge_batch_id,
    s.judge_attempt_seq,
    s.created_at,
    s.finished_at,
    p.active_version_id,
    p.active_testset_id,
    ts.case_count AS active_testset_case_count
FROM submissions s
JOIN problems p ON p.id = s.problem_id
LEFT JOIN test_sets ts ON ts.id = p.active_testset_id AND ts.status = 'READY'
WHERE s.id = sqlc.arg(id)
FOR UPDATE OF s;

-- name: EnsureInitialAttemptSnapshot :exec
INSERT INTO judge_attempts (
    submission_id,
    attempt_no,
    trigger_reason,
    testset_id,
    verdict,
    passed_count,
    total_count,
    time_ms,
    memory_kb,
    compile_log,
    judge_env_version,
    results_json,
    started_at,
    finished_at
)
VALUES (
    sqlc.arg(submission_id),
    sqlc.arg(attempt_no),
    'INITIAL',
    sqlc.narg(testset_id),
    sqlc.narg(verdict),
    COALESCE(sqlc.narg(passed_count)::int, 0),
    sqlc.arg(total_count),
    sqlc.narg(time_ms),
    sqlc.narg(memory_kb),
    sqlc.narg(compile_log),
    sqlc.narg(judge_env_version),
    sqlc.arg(results_json),
    sqlc.arg(started_at),
    sqlc.narg(finished_at)
)
ON CONFLICT (submission_id, attempt_no) DO NOTHING;

-- name: ResetSubmissionForRejudge :one
UPDATE submissions
SET status = 'PENDING',
    verdict = NULL,
    passed_count = NULL,
    score = NULL,
    total_count = sqlc.arg(total_count),
    current_case = 0,
    time_ms = NULL,
    memory_kb = NULL,
    compile_log = NULL,
    judge_env_version = NULL,
    attempt_count = 0,
    claim_token = NULL,
    lease_until = NULL,
    finished_at = NULL,
    queue_priority = 'rejudge',
    problem_version_id = sqlc.narg(problem_version_id),
    testset_id = sqlc.narg(testset_id),
    rejudge_batch_id = sqlc.narg(rejudge_batch_id),
    judge_attempt_seq = sqlc.arg(judge_attempt_seq)
WHERE id = sqlc.arg(id)
RETURNING id, status, queue_priority, judge_attempt_seq;

-- name: CancelSubmissionByID :one
UPDATE submissions
SET status = 'CANCELLED',
    verdict = NULL,
    claim_token = NULL,
    lease_until = NULL,
    finished_at = now()
WHERE id = sqlc.arg(id)
  AND status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING')
RETURNING id, status, rejudge_batch_id;

-- name: LockProblemSubmissionsForRejudge :many
SELECT
    s.id,
    s.status,
    s.verdict,
    s.passed_count,
    s.total_count,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.judge_env_version,
    s.testset_id,
    s.judge_attempt_seq,
    s.created_at,
    s.finished_at
FROM submissions s
WHERE s.problem_id = sqlc.arg(problem_id)
  AND s.status <> 'CANCELLED'
ORDER BY s.created_at ASC
FOR UPDATE OF s;

-- name: CreateRejudgeBatch :one
INSERT INTO rejudge_batches (
    problem_id,
    testset_id,
    requested_by,
    total_count,
    status
)
VALUES (
    sqlc.arg(problem_id),
    sqlc.narg(testset_id),
    sqlc.arg(requested_by),
    sqlc.arg(total_count),
    CASE WHEN sqlc.arg(total_count)::int = 0 THEN 'FINISHED' ELSE 'PENDING' END
)
RETURNING id, problem_id, testset_id, requested_by, total_count, completed_count, status, created_at, finished_at;

-- name: FinishEmptyRejudgeBatch :exec
UPDATE rejudge_batches
SET finished_at = now()
WHERE id = sqlc.arg(id)
  AND total_count = 0
  AND finished_at IS NULL;

-- name: GetRejudgeBatchByID :one
SELECT
    rb.id,
    rb.problem_id,
    p.code AS problem_code,
    p.title AS problem_title,
    rb.testset_id,
    rb.requested_by,
    rb.total_count,
    rb.completed_count,
    rb.status,
    rb.created_at,
    rb.finished_at
FROM rejudge_batches rb
LEFT JOIN problems p ON p.id = rb.problem_id
WHERE rb.id = sqlc.arg(id);

-- name: ListRejudgeBatches :many
SELECT
    rb.id,
    rb.problem_id,
    p.code AS problem_code,
    p.title AS problem_title,
    rb.testset_id,
    rb.requested_by,
    rb.total_count,
    rb.completed_count,
    rb.status,
    rb.created_at,
    rb.finished_at
FROM rejudge_batches rb
LEFT JOIN problems p ON p.id = rb.problem_id
ORDER BY rb.created_at DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountRejudgeBatches :one
SELECT count(*)::int
FROM rejudge_batches;

-- name: ListSubmissionJudgeAttempts :many
SELECT
    id,
    submission_id,
    attempt_no,
    trigger_reason,
    rejudge_batch_id,
    testset_id,
    worker_id,
    verdict,
    passed_count,
    total_count,
    time_ms,
    memory_kb,
    compile_log,
    judge_env_version,
    checker_type,
    checker_config,
    results_json,
    started_at,
    finished_at
FROM judge_attempts
WHERE submission_id = sqlc.arg(submission_id)
ORDER BY attempt_no DESC;

-- name: GetQueueOverviewDB :one
SELECT
    (SELECT count(*)::bigint FROM outbox_events WHERE published_at IS NULL) AS outbox_unpublished,
    (SELECT count(*)::bigint FROM submissions WHERE status IN ('COMPILING', 'RUNNING', 'JUDGING') AND lease_until < now()) AS expired_leases,
    (SELECT count(*)::bigint FROM submissions WHERE status = 'PENDING') AS status_pending,
    (SELECT count(*)::bigint FROM submissions WHERE status = 'COMPILING') AS status_compiling,
    (SELECT count(*)::bigint FROM submissions WHERE status = 'RUNNING') AS status_running,
    (SELECT count(*)::bigint FROM submissions WHERE status = 'JUDGING') AS status_judging,
    (SELECT count(*)::bigint FROM submissions WHERE status = 'FINISHED') AS status_finished,
    (SELECT count(*)::bigint FROM submissions WHERE status = 'CANCELLED') AS status_cancelled,
    (SELECT count(*)::bigint FROM submissions WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING') AND queue_priority = 'contest') AS priority_contest,
    (SELECT count(*)::bigint FROM submissions WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING') AND queue_priority = 'realtime') AS priority_realtime,
    (SELECT count(*)::bigint FROM submissions WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING') AND queue_priority = 'rejudge') AS priority_rejudge;
