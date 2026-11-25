-- +goose Up

CREATE TABLE problems (
    id BIGSERIAL PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    tags TEXT[] NOT NULL DEFAULT '{}',
    statement_md TEXT NOT NULL,
    time_limit_ms INT NOT NULL,
    memory_limit_mb INT NOT NULL,
    published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE test_cases (
    id BIGSERIAL PRIMARY KEY,
    problem_id BIGINT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
    ordinal INT NOT NULL,
    input_text TEXT NOT NULL,
    expected_output_text TEXT NOT NULL,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (problem_id, ordinal)
);

CREATE TABLE submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id BIGINT NOT NULL REFERENCES problems(id),
    language TEXT NOT NULL DEFAULT 'cpp20',
    source_code TEXT NOT NULL,
    session_token_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'JUDGING', 'FINISHED')),
    verdict TEXT CHECK (verdict IS NULL OR verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'SE')),
    passed_count INT NOT NULL DEFAULT 0,
    total_count INT NOT NULL DEFAULT 0,
    time_ms INT,
    memory_kb INT,
    compile_log TEXT,
    attempt_count INT NOT NULL DEFAULT 0,
    claim_token UUID,
    lease_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX submissions_claim_idx ON submissions (status, lease_until, created_at);
CREATE INDEX submissions_session_idx ON submissions (session_token_hash, created_at DESC);
CREATE INDEX test_cases_problem_idx ON test_cases (problem_id, ordinal);

-- +goose Down

DROP TABLE submissions;
DROP TABLE test_cases;
DROP TABLE problems;
