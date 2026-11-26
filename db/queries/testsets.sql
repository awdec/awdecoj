-- name: ListTestSetsPendingArchive :many
SELECT id, problem_id, storage_key
FROM test_sets
WHERE status = 'VALIDATING'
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

-- name: MarkTestSetReady :execrows
UPDATE test_sets
SET archive_sha256 = sqlc.arg(archive_sha256),
    case_count = sqlc.arg(case_count)::int,
    total_uncompressed_bytes = sqlc.arg(total_uncompressed_bytes)::bigint,
    status = 'READY'
WHERE id = sqlc.arg(id)
  AND status = 'VALIDATING';
