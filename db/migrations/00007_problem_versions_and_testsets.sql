-- +goose Up

ALTER TABLE problems
    ADD COLUMN visibility TEXT NOT NULL DEFAULT 'PUBLIC'
        CHECK (visibility IN ('DRAFT', 'PUBLIC', 'CONTEST_ONLY', 'ARCHIVED')),
    ADD COLUMN active_version_id UUID,
    ADD COLUMN active_testset_id UUID;

CREATE TABLE problem_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id BIGINT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
    version_num INT NOT NULL CHECK (version_num > 0),
    statement_md TEXT NOT NULL,
    time_limit_ms INT NOT NULL CHECK (time_limit_ms > 0),
    memory_limit_kb INT NOT NULL CHECK (memory_limit_kb > 0),
    language_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (problem_id, version_num)
);

CREATE TABLE test_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id BIGINT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
    version_num INT NOT NULL CHECK (version_num > 0),
    storage_key TEXT NOT NULL,
    archive_sha256 TEXT NOT NULL DEFAULT '',
    case_count INT NOT NULL DEFAULT 0 CHECK (case_count >= 0),
    total_uncompressed_bytes BIGINT NOT NULL DEFAULT 0 CHECK (total_uncompressed_bytes >= 0),
    checker_type TEXT NOT NULL DEFAULT 'standard' CHECK (checker_type IN ('standard', 'float_eps', 'spj')),
    checker_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'VALIDATING' CHECK (status IN ('VALIDATING', 'READY', 'FAILED')),
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (problem_id, version_num),
    CHECK (status <> 'READY' OR archive_sha256 ~ '^[0-9a-f]{64}$')
);

ALTER TABLE problems
    ADD CONSTRAINT problems_active_version_fk
        FOREIGN KEY (active_version_id) REFERENCES problem_versions(id) ON DELETE SET NULL,
    ADD CONSTRAINT problems_active_testset_fk
        FOREIGN KEY (active_testset_id) REFERENCES test_sets(id) ON DELETE SET NULL;

CREATE TABLE test_case_manifests (
    testset_id UUID NOT NULL REFERENCES test_sets(id) ON DELETE CASCADE,
    ordinal INT NOT NULL CHECK (ordinal > 0),
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    input_object_key TEXT NOT NULL,
    output_object_key TEXT NOT NULL,
    input_sha256 TEXT NOT NULL CHECK (input_sha256 ~ '^[0-9a-f]{64}$'),
    output_sha256 TEXT NOT NULL CHECK (output_sha256 ~ '^[0-9a-f]{64}$'),
    input_bytes BIGINT NOT NULL CHECK (input_bytes >= 0),
    output_bytes BIGINT NOT NULL CHECK (output_bytes >= 0),
    PRIMARY KEY (testset_id, ordinal)
);

ALTER TABLE submissions
    ADD COLUMN problem_version_id UUID REFERENCES problem_versions(id) ON DELETE SET NULL,
    ADD COLUMN testset_id UUID REFERENCES test_sets(id) ON DELETE SET NULL;

CREATE INDEX submissions_testset_idx ON submissions (testset_id, created_at);
CREATE INDEX test_case_manifests_object_keys_idx ON test_case_manifests (input_object_key, output_object_key);

INSERT INTO problem_versions (
    problem_id,
    version_num,
    statement_md,
    time_limit_ms,
    memory_limit_kb,
    created_by
)
SELECT
    id,
    1,
    statement_md,
    time_limit_ms,
    memory_limit_mb * 1024,
    '00000000-0000-0000-0000-000000000001'
FROM problems;

UPDATE problems p
SET active_version_id = pv.id
FROM problem_versions pv
WHERE pv.problem_id = p.id AND pv.version_num = 1;

WITH legacy_test_sets AS (
    SELECT
        gen_random_uuid() AS id,
        p.id AS problem_id,
        count(tc.id)::int AS case_count,
        coalesce(sum(
            octet_length(replace(replace(tc.input_text, E'\r\n', E'\n'), E'\r', E'\n')) +
            octet_length(replace(replace(tc.expected_output_text, E'\r\n', E'\n'), E'\r', E'\n'))
        ), 0)::bigint AS total_uncompressed_bytes
    FROM problems p
    LEFT JOIN test_cases tc ON tc.problem_id = p.id
    GROUP BY p.id
)
INSERT INTO test_sets (
    id,
    problem_id,
    version_num,
    storage_key,
    case_count,
    total_uncompressed_bytes,
    status,
    created_by
)
SELECT
    id,
    problem_id,
    1,
    'testsets/' || id || '/archive.zip',
    case_count,
    total_uncompressed_bytes,
    'VALIDATING',
    '00000000-0000-0000-0000-000000000001'
FROM legacy_test_sets;

UPDATE problems p
SET active_testset_id = ts.id
FROM test_sets ts
WHERE ts.problem_id = p.id AND ts.version_num = 1;

INSERT INTO test_case_manifests (
    testset_id,
    ordinal,
    is_sample,
    input_object_key,
    output_object_key,
    input_sha256,
    output_sha256,
    input_bytes,
    output_bytes
)
SELECT
    ts.id,
    tc.ordinal,
    tc.is_sample,
    'testsets/' || ts.id || '/cases/' || lpad(tc.ordinal::text, 4, '0') || '.in',
    'testsets/' || ts.id || '/cases/' || lpad(tc.ordinal::text, 4, '0') || '.out',
    encode(sha256(convert_to(replace(replace(tc.input_text, E'\r\n', E'\n'), E'\r', E'\n'), 'UTF8')), 'hex'),
    encode(sha256(convert_to(replace(replace(tc.expected_output_text, E'\r\n', E'\n'), E'\r', E'\n'), 'UTF8')), 'hex'),
    octet_length(replace(replace(tc.input_text, E'\r\n', E'\n'), E'\r', E'\n')),
    octet_length(replace(replace(tc.expected_output_text, E'\r\n', E'\n'), E'\r', E'\n'))
FROM test_cases tc
JOIN test_sets ts ON ts.problem_id = tc.problem_id AND ts.version_num = 1;

UPDATE submissions s
SET problem_version_id = p.active_version_id,
    testset_id = p.active_testset_id
FROM problems p
WHERE p.id = s.problem_id
  AND (s.problem_version_id IS NULL OR s.testset_id IS NULL);

-- +goose Down

DROP INDEX IF EXISTS test_case_manifests_object_keys_idx;
DROP INDEX IF EXISTS submissions_testset_idx;

ALTER TABLE submissions
    DROP COLUMN IF EXISTS testset_id,
    DROP COLUMN IF EXISTS problem_version_id;

ALTER TABLE problems
    DROP CONSTRAINT IF EXISTS problems_active_testset_fk,
    DROP CONSTRAINT IF EXISTS problems_active_version_fk;

DROP TABLE IF EXISTS test_case_manifests;

ALTER TABLE problems
    DROP COLUMN IF EXISTS active_testset_id,
    DROP COLUMN IF EXISTS active_version_id;

DROP TABLE IF EXISTS test_sets;
DROP TABLE IF EXISTS problem_versions;

ALTER TABLE problems DROP COLUMN IF EXISTS visibility;
