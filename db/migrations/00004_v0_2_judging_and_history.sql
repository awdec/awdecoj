-- +goose Up

ALTER TABLE submissions DROP CONSTRAINT submissions_status_check;
ALTER TABLE submissions
    ADD CONSTRAINT submissions_status_check
    CHECK (status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING', 'FINISHED'));

ALTER TABLE submissions DROP CONSTRAINT submissions_verdict_check;
ALTER TABLE submissions
    ADD CONSTRAINT submissions_verdict_check
    CHECK (verdict IS NULL OR verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'OLE', 'CE', 'SE'));

ALTER TABLE submissions
    ADD CONSTRAINT submissions_language_check
    CHECK (language IN ('cpp20', 'python3'));

ALTER TABLE submissions
    ADD COLUMN current_case INT NOT NULL DEFAULT 0,
    ADD COLUMN judge_env_version TEXT;

CREATE INDEX submissions_session_problem_idx
    ON submissions (session_token_hash, problem_id, created_at DESC);

CREATE TABLE submission_test_results (
    submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    ordinal INT NOT NULL,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    verdict TEXT NOT NULL CHECK (verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'OLE', 'SE')),
    time_ms INT NOT NULL,
    memory_kb INT NOT NULL,
    PRIMARY KEY (submission_id, ordinal)
);

-- +goose Down

DROP TABLE IF EXISTS submission_test_results;
DROP INDEX IF EXISTS submissions_session_problem_idx;

ALTER TABLE submissions
    DROP COLUMN IF EXISTS judge_env_version,
    DROP COLUMN IF EXISTS current_case;

ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_language_check;

ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_verdict_check;
UPDATE submissions SET verdict = 'WA' WHERE verdict = 'OLE';
ALTER TABLE submissions
    ADD CONSTRAINT submissions_verdict_check
    CHECK (verdict IS NULL OR verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'SE'));

ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_status_check;
UPDATE submissions SET status = 'JUDGING' WHERE status IN ('COMPILING', 'RUNNING');
ALTER TABLE submissions
    ADD CONSTRAINT submissions_status_check
    CHECK (status IN ('PENDING', 'JUDGING', 'FINISHED'));
