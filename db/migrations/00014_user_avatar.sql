-- +goose Up
ALTER TABLE users ADD COLUMN avatar_id smallint NOT NULL DEFAULT 0
    CHECK (avatar_id BETWEEN 0 AND 20);

-- +goose Down
ALTER TABLE users DROP COLUMN avatar_id;
