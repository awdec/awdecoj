-- +goose Up

CREATE TABLE problem_tags (
    name TEXT PRIMARY KEY,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO problem_tags (name)
SELECT DISTINCT tag
FROM problems, unnest(tags) AS tag
WHERE btrim(tag) <> ''
ON CONFLICT (name) DO NOTHING;

CREATE TABLE solution_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id BIGINT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
    problem_version_id UUID REFERENCES problem_versions(id) ON DELETE SET NULL,
    testset_id UUID NOT NULL REFERENCES test_sets(id) ON DELETE CASCADE,
    requested_by UUID NOT NULL REFERENCES users(id),
    language TEXT NOT NULL CHECK (language IN ('cpp20', 'python3')),
    source_code TEXT NOT NULL,
    time_limit_ms INT NOT NULL CHECK (time_limit_ms > 0),
    memory_limit_mb INT NOT NULL CHECK (memory_limit_mb > 0),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RUNNING', 'FINISHED')),
    verdict TEXT CHECK (verdict IS NULL OR verdict IN ('AC', 'WA', 'TLE', 'MLE', 'RE', 'OLE', 'CE', 'SE')),
    passed_count INT NOT NULL DEFAULT 0,
    total_count INT NOT NULL DEFAULT 0,
    max_time_ms INT,
    max_memory_kb INT,
    compile_log TEXT,
    judge_env_version TEXT,
    results_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    claim_token UUID,
    lease_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX solution_verifications_claim_idx ON solution_verifications (status, lease_until, created_at);
CREATE INDEX solution_verifications_problem_idx ON solution_verifications (problem_id, created_at DESC);

-- +goose Down

DROP INDEX IF EXISTS solution_verifications_problem_idx;
DROP INDEX IF EXISTS solution_verifications_claim_idx;
DROP TABLE IF EXISTS solution_verifications;
DROP TABLE IF EXISTS problem_tags;
