-- +goose Up

CREATE TABLE outbox_events (
    id BIGSERIAL PRIMARY KEY,
    topic TEXT NOT NULL CHECK (topic IN ('judge.contest', 'judge.realtime', 'judge.rejudge')),
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

CREATE INDEX outbox_events_unpublished_idx
    ON outbox_events (id)
    WHERE published_at IS NULL;

CREATE TABLE rejudge_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id BIGINT REFERENCES problems(id) ON DELETE CASCADE,
    testset_id UUID REFERENCES test_sets(id) ON DELETE SET NULL,
    requested_by UUID NOT NULL REFERENCES users(id),
    total_count INT NOT NULL DEFAULT 0 CHECK (total_count >= 0),
    completed_count INT NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RUNNING', 'FINISHED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX rejudge_batches_created_idx ON rejudge_batches (created_at DESC);

CREATE TABLE judge_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    attempt_no INT NOT NULL CHECK (attempt_no > 0),
    trigger_reason TEXT NOT NULL CHECK (trigger_reason IN ('INITIAL', 'LEASE_RECOVERY', 'ADMIN_REJUDGE')),
    rejudge_batch_id UUID REFERENCES rejudge_batches(id) ON DELETE SET NULL,
    testset_id UUID REFERENCES test_sets(id) ON DELETE SET NULL,
    worker_id TEXT NOT NULL DEFAULT '',
    verdict TEXT CHECK (verdict IS NULL OR verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'OLE', 'CE', 'SE')),
    passed_count INT NOT NULL DEFAULT 0,
    total_count INT NOT NULL DEFAULT 0,
    time_ms INT,
    memory_kb INT,
    compile_log TEXT,
    judge_env_version TEXT,
    results_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    UNIQUE (submission_id, attempt_no)
);

CREATE INDEX judge_attempts_submission_idx ON judge_attempts (submission_id, attempt_no DESC);

ALTER TABLE submissions DROP CONSTRAINT submissions_status_check;
ALTER TABLE submissions
    ADD CONSTRAINT submissions_status_check
    CHECK (status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING', 'FINISHED', 'CANCELLED'));

ALTER TABLE submissions
    ADD COLUMN queue_priority TEXT NOT NULL DEFAULT 'realtime'
        CHECK (queue_priority IN ('contest', 'realtime', 'rejudge')),
    ADD COLUMN rejudge_batch_id UUID REFERENCES rejudge_batches(id) ON DELETE SET NULL,
    ADD COLUMN judge_attempt_seq INT NOT NULL DEFAULT 0 CHECK (judge_attempt_seq >= 0),
    ADD COLUMN contest_id UUID;

CREATE INDEX submissions_priority_claim_idx
    ON submissions (queue_priority, created_at)
    WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING');

CREATE INDEX submissions_rejudge_batch_idx
    ON submissions (rejudge_batch_id)
    WHERE rejudge_batch_id IS NOT NULL;

-- Backfill initial attempt rows for historical finished submissions so every finished submission
-- starts with a baseline history record before future rejudges append attempt #2+.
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
SELECT
    s.id,
    GREATEST(1, s.attempt_count),
    'INITIAL',
    s.testset_id,
    s.verdict,
    s.passed_count,
    s.total_count,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.judge_env_version,
    COALESCE((
        SELECT jsonb_agg(
            jsonb_build_object(
                'ordinal', str.ordinal,
                'isSample', str.is_sample,
                'verdict', str.verdict,
                'timeMs', str.time_ms,
                'memoryKb', str.memory_kb
            )
            ORDER BY str.ordinal
        )
        FROM submission_test_results str
        WHERE str.submission_id = s.id
    ), '[]'::jsonb),
    s.created_at,
    s.finished_at
FROM submissions s
WHERE s.status = 'FINISHED'
  AND NOT EXISTS (
      SELECT 1 FROM judge_attempts ja WHERE ja.submission_id = s.id
  );

UPDATE submissions s
SET judge_attempt_seq = COALESCE((
    SELECT max(ja.attempt_no) FROM judge_attempts ja WHERE ja.submission_id = s.id
), s.attempt_count);

-- +goose Down

DROP INDEX IF EXISTS submissions_rejudge_batch_idx;
DROP INDEX IF EXISTS submissions_priority_claim_idx;

ALTER TABLE submissions
    DROP COLUMN IF EXISTS contest_id,
    DROP COLUMN IF EXISTS judge_attempt_seq,
    DROP COLUMN IF EXISTS rejudge_batch_id,
    DROP COLUMN IF EXISTS queue_priority;

UPDATE submissions
SET status = 'FINISHED',
    verdict = COALESCE(verdict, 'SE'),
    finished_at = COALESCE(finished_at, now())
WHERE status = 'CANCELLED';

ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_status_check;
ALTER TABLE submissions
    ADD CONSTRAINT submissions_status_check
    CHECK (status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING', 'FINISHED'));

DROP INDEX IF EXISTS judge_attempts_submission_idx;
DROP TABLE IF EXISTS judge_attempts;

DROP INDEX IF EXISTS rejudge_batches_created_idx;
DROP TABLE IF EXISTS rejudge_batches;

DROP INDEX IF EXISTS outbox_events_unpublished_idx;
DROP TABLE IF EXISTS outbox_events;
