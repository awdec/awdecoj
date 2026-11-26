-- name: ListTestSetsPendingArchive :many
SELECT id, problem_id, storage_key
FROM test_sets
WHERE status = 'VALIDATING'
  AND archive_sha256 = ''
  AND storage_key LIKE 'testsets/%'
ORDER BY problem_id, version_num;

-- name: ListLegacyCasesForArchive :many
SELECT
    ordinal,
    is_sample,
    replace(replace(input_text, E'\r\n', E'\n'), E'\r', E'\n') AS input_text,
    replace(replace(expected_output_text, E'\r\n', E'\n'), E'\r', E'\n') AS expected_output_text
FROM test_cases
WHERE problem_id = sqlc.arg(problem_id)
ORDER BY ordinal;

-- name: ListTestSetManifestsForArchive :many
SELECT ordinal, is_sample, input_object_key, output_object_key,
    input_sha256, output_sha256, input_bytes, output_bytes
FROM test_case_manifests
WHERE testset_id = sqlc.arg(testset_id)
ORDER BY ordinal;

-- name: LockProblemForTestSetImport :one
SELECT id
FROM problems
WHERE id = sqlc.arg(problem_id)
FOR UPDATE;

-- name: GetNextTestSetVersion :one
SELECT (COALESCE(MAX(version_num), 0) + 1)::int AS version_num
FROM test_sets
WHERE problem_id = sqlc.arg(problem_id);

-- name: InsertTestSet :exec
INSERT INTO test_sets (
    id,
    problem_id,
    version_num,
    storage_key,
    archive_sha256,
    case_count,
    total_uncompressed_bytes,
    created_by
)
VALUES (
    sqlc.arg(id),
    sqlc.arg(problem_id),
    sqlc.arg(version_num)::int,
    sqlc.arg(storage_key),
    sqlc.arg(archive_sha256),
    sqlc.arg(case_count)::int,
    sqlc.arg(total_uncompressed_bytes)::bigint,
    sqlc.arg(created_by)
);

-- name: InsertTestCaseManifest :exec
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
VALUES (
    sqlc.arg(testset_id),
    sqlc.arg(ordinal)::int,
    sqlc.arg(is_sample),
    sqlc.arg(input_object_key),
    sqlc.arg(output_object_key),
    sqlc.arg(input_sha256),
    sqlc.arg(output_sha256),
    sqlc.arg(input_bytes)::bigint,
    sqlc.arg(output_bytes)::bigint
);

-- name: MarkTestSetFailed :exec
UPDATE test_sets
SET status = 'FAILED'
WHERE id = sqlc.arg(id)
  AND status = 'VALIDATING';

-- name: MarkTestSetReady :execrows
UPDATE test_sets
SET archive_sha256 = sqlc.arg(archive_sha256),
    case_count = sqlc.arg(case_count)::int,
    total_uncompressed_bytes = sqlc.arg(total_uncompressed_bytes)::bigint,
    status = 'READY'
WHERE id = sqlc.arg(id)
  AND status = 'VALIDATING';
