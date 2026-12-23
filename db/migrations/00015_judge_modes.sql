-- +goose Up

ALTER TABLE submissions
    ADD COLUMN judge_mode TEXT NOT NULL DEFAULT 'icpc',
    ADD COLUMN score DOUBLE PRECISION,
    ADD CONSTRAINT submissions_judge_mode_check CHECK (judge_mode IN ('icpc', 'ioi')),
    ADD CONSTRAINT submissions_score_check CHECK (score IS NULL OR (score >= 0 AND score <= 100));

ALTER TABLE submissions
    ALTER COLUMN passed_count DROP NOT NULL,
    ALTER COLUMN passed_count DROP DEFAULT;

-- +goose Down

ALTER TABLE submissions ALTER COLUMN passed_count SET DEFAULT 0;
UPDATE submissions SET passed_count = 0 WHERE passed_count IS NULL;
ALTER TABLE submissions
    ALTER COLUMN passed_count SET NOT NULL,
    DROP CONSTRAINT IF EXISTS submissions_score_check,
    DROP CONSTRAINT IF EXISTS submissions_judge_mode_check,
    DROP COLUMN IF EXISTS score,
    DROP COLUMN IF EXISTS judge_mode;
