-- +goose Up

-- Finished submissions are scanned by time for the home-page judge activity and by the V1.0
-- daily-quota check; the status partial index from 00009 only covers in-flight rows.
CREATE INDEX submissions_finished_at_idx
    ON submissions (finished_at)
    WHERE status = 'FINISHED';

-- +goose Down

DROP INDEX IF EXISTS submissions_finished_at_idx;
