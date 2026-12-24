-- +goose Up
CREATE TABLE daily_check_ins (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    check_in_date date NOT NULL,
    checked_at timestamptz NOT NULL,
    fortune text NOT NULL CHECK (fortune IN ('凶', '大凶', '吉', '大吉')),
    quote_id text NOT NULL CHECK (char_length(quote_id) BETWEEN 1 AND 60),
    quote_content text NOT NULL CHECK (char_length(quote_content) BETWEEN 1 AND 500),
    quote_source text NOT NULL CHECK (char_length(quote_source) BETWEEN 1 AND 100),
    PRIMARY KEY (user_id, check_in_date)
);

-- The API can create and read a user's own check-ins, but cannot alter or delete history.
GRANT SELECT, INSERT ON daily_check_ins TO oj_app;

-- +goose Down
DROP TABLE daily_check_ins;
