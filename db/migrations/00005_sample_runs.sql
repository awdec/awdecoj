-- +goose Up

CREATE TABLE sample_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id BIGINT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
    session_token_hash TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('cpp20', 'python3')),
    source_code TEXT NOT NULL,
    custom_input TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RUNNING', 'FINISHED')),
    verdict TEXT CHECK (verdict IS NULL OR verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'OLE', 'CE', 'SE')),
    compile_log TEXT,
    results_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    claim_token UUID,
    lease_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX sample_runs_claim_idx ON sample_runs (status, lease_until, created_at);
CREATE INDEX sample_runs_session_idx ON sample_runs (id, session_token_hash);

-- +goose Down

DROP TABLE IF EXISTS sample_runs;
