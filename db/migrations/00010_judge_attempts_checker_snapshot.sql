-- +goose Up

-- Snapshot the output comparer used for each judge attempt. Test sets can have their checker
-- adjusted on (re-)activation, so without this the history could not explain why the same testset_id
-- produced different verdicts across attempts.
ALTER TABLE judge_attempts
    ADD COLUMN checker_type TEXT NOT NULL DEFAULT 'standard',
    ADD COLUMN checker_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Best-effort backfill for attempts recorded before the snapshot existed: the test set's current
-- checker is the closest known value.
UPDATE judge_attempts ja
SET checker_type = ts.checker_type,
    checker_config = COALESCE(ts.checker_config, '{}'::jsonb)
FROM test_sets ts
WHERE ja.testset_id = ts.id;

-- +goose Down

ALTER TABLE judge_attempts
    DROP COLUMN IF EXISTS checker_config,
    DROP COLUMN IF EXISTS checker_type;
