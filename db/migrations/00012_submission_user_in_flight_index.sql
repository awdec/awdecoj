-- +goose Up

-- Supports fast per-user in-flight submission counting while excluding admin rejudges.
CREATE INDEX submissions_user_in_flight_idx
    ON submissions (user_id)
    WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING')
      AND queue_priority <> 'rejudge';

-- +goose Down

DROP INDEX IF EXISTS submissions_user_in_flight_idx;
