-- +goose Up

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,24}$'),
    email TEXT,
    display_name TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING_BOOTSTRAP' CHECK (status IN ('PENDING_BOOTSTRAP', 'ACTIVE', 'DISABLED')),
    invite_code_id UUID,
    is_legacy_anon BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_unique_idx ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE invitation_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    note TEXT NOT NULL DEFAULT '',
    max_uses INT NOT NULL DEFAULT 0 CHECK (max_uses >= 0),
    used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    expires_at TIMESTAMPTZ,
    disabled_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD CONSTRAINT users_invite_code_fk FOREIGN KEY (invite_code_id) REFERENCES invitation_codes(id);

CREATE TABLE user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'problem_setter', 'admin')),
    PRIMARY KEY (user_id, role)
);

CREATE TABLE user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT NOT NULL DEFAULT '',
    ip_prefix TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX user_sessions_user_idx ON user_sessions (user_id, revoked_at, expires_at);

CREATE TABLE audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id),
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    request_id TEXT NOT NULL DEFAULT '',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX audit_logs_target_idx ON audit_logs (target_type, target_id, created_at DESC);

-- Bootstrap the built-in admin account used for legacy anonymous archival.
-- The password is intentionally unusable until admin-bootstrap initializes it.
INSERT INTO users (id, username, display_name, password_hash, status)
VALUES ('00000000-0000-0000-0000-000000000001', 'admin', 'Administrator', '', 'PENDING_BOOTSTRAP');

INSERT INTO user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-000000000001', 'admin');

-- Archive all historical anonymous submissions and sample runs to admin.
ALTER TABLE submissions ADD COLUMN user_id UUID REFERENCES users(id);
ALTER TABLE submissions ADD COLUMN is_legacy_anon BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE submissions
SET user_id = '00000000-0000-0000-0000-000000000001',
    is_legacy_anon = TRUE
WHERE user_id IS NULL;

ALTER TABLE submissions ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE sample_runs ADD COLUMN user_id UUID REFERENCES users(id);
ALTER TABLE sample_runs ADD COLUMN is_legacy_anon BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE sample_runs
SET user_id = '00000000-0000-0000-0000-000000000001',
    is_legacy_anon = TRUE
WHERE user_id IS NULL;

ALTER TABLE sample_runs ALTER COLUMN user_id SET NOT NULL;

CREATE INDEX idx_submissions_user_created ON submissions (user_id, created_at DESC);
CREATE INDEX idx_submissions_user_problem ON submissions (user_id, problem_id, verdict);

-- +goose Down

DROP INDEX IF EXISTS idx_submissions_user_problem;
DROP INDEX IF EXISTS idx_submissions_user_created;

ALTER TABLE sample_runs DROP COLUMN IF EXISTS is_legacy_anon;
ALTER TABLE sample_runs DROP COLUMN IF EXISTS user_id;

ALTER TABLE submissions DROP COLUMN IF EXISTS is_legacy_anon;
ALTER TABLE submissions DROP COLUMN IF EXISTS user_id;

DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS user_roles;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_invite_code_fk;
DROP TABLE IF EXISTS invitation_codes;
DROP TABLE IF EXISTS users;
