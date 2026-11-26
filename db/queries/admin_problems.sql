-- name: ListAdminProblems :many
SELECT
    p.id,
    p.code,
    p.slug,
    p.title,
    p.difficulty,
    p.visibility,
    p.tags,
    COALESCE(pv.time_limit_ms, p.time_limit_ms)::int AS time_limit_ms,
    (CASE WHEN pv.id IS NOT NULL THEN GREATEST(1, pv.memory_limit_kb / 1024) ELSE p.memory_limit_mb END)::int AS memory_limit_mb,
    p.active_version_id,
    COALESCE(pv.version_num, 0)::int AS active_version_num,
    p.active_testset_id,
    COALESCE(ts.version_num, 0)::int AS active_testset_version_num,
    COALESCE(ts.case_count, 0)::int AS active_testset_case_count,
    p.created_at
FROM problems p
LEFT JOIN problem_versions pv ON pv.id = p.active_version_id
LEFT JOIN test_sets ts ON ts.id = p.active_testset_id
WHERE (sqlc.arg(visibility)::text = '' OR p.visibility = sqlc.arg(visibility)::text)
  AND (
    sqlc.arg(query)::text = ''
    OR p.code ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.title ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.slug ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
  )
ORDER BY p.id DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountAdminProblems :one
SELECT count(*)::int
FROM problems p
WHERE (sqlc.arg(visibility)::text = '' OR p.visibility = sqlc.arg(visibility)::text)
  AND (
    sqlc.arg(query)::text = ''
    OR p.code ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.title ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
    OR p.slug ILIKE '%' || sqlc.arg(query)::text || '%' ESCAPE '\'
  );

-- name: GetAdminProblemByID :one
SELECT
    p.id,
    p.code,
    p.slug,
    p.title,
    p.difficulty,
    p.visibility,
    p.tags,
    COALESCE(pv.statement_md, p.statement_md)::text AS statement_md,
    COALESCE(pv.time_limit_ms, p.time_limit_ms)::int AS time_limit_ms,
    (CASE WHEN pv.id IS NOT NULL THEN GREATEST(1, pv.memory_limit_kb / 1024) ELSE p.memory_limit_mb END)::int AS memory_limit_mb,
    p.published,
    p.active_version_id,
    p.active_testset_id,
    p.created_at
FROM problems p
LEFT JOIN problem_versions pv ON pv.id = p.active_version_id
WHERE p.id = sqlc.arg(id);

-- name: LockAdminProblem :one
SELECT
    id,
    code,
    slug,
    title,
    difficulty,
    tags,
    statement_md,
    time_limit_ms,
    memory_limit_mb,
    published,
    visibility,
    active_version_id,
    active_testset_id,
    created_at
FROM problems
WHERE id = sqlc.arg(id)
FOR UPDATE;

-- name: CreateAdminProblem :one
INSERT INTO problems (
    code,
    slug,
    title,
    difficulty,
    tags,
    statement_md,
    time_limit_ms,
    memory_limit_mb,
    published,
    visibility
)
VALUES (
    sqlc.arg(code),
    sqlc.arg(slug),
    sqlc.arg(title),
    sqlc.arg(difficulty),
    sqlc.arg(tags),
    sqlc.arg(statement_md),
    sqlc.arg(time_limit_ms),
    sqlc.arg(memory_limit_mb),
    FALSE,
    'DRAFT'
)
RETURNING id, code, slug, title, difficulty, visibility, tags, statement_md, time_limit_ms, memory_limit_mb, published, active_version_id, active_testset_id, created_at;

-- name: UpdateAdminProblem :exec
UPDATE problems
SET title = sqlc.arg(title),
    difficulty = sqlc.arg(difficulty),
    tags = sqlc.arg(tags),
    statement_md = sqlc.arg(statement_md),
    time_limit_ms = sqlc.arg(time_limit_ms),
    memory_limit_mb = sqlc.arg(memory_limit_mb),
    active_version_id = sqlc.arg(active_version_id)
WHERE id = sqlc.arg(id);

-- name: SetAdminProblemActiveVersion :exec
UPDATE problems
SET active_version_id = sqlc.arg(active_version_id)
WHERE id = sqlc.arg(id);

-- name: GetNextProblemVersionNum :one
SELECT (COALESCE(MAX(version_num), 0) + 1)::int AS version_num
FROM problem_versions
WHERE problem_id = sqlc.arg(problem_id);

-- name: InsertProblemVersion :one
INSERT INTO problem_versions (
    problem_id,
    version_num,
    statement_md,
    time_limit_ms,
    memory_limit_kb,
    created_by
)
VALUES (
    sqlc.arg(problem_id),
    sqlc.arg(version_num),
    sqlc.arg(statement_md),
    sqlc.arg(time_limit_ms),
    sqlc.arg(memory_limit_kb),
    sqlc.arg(created_by)
)
RETURNING id, problem_id, version_num, statement_md, time_limit_ms, memory_limit_kb, created_by, created_at;

-- name: ListProblemVersions :many
SELECT id, problem_id, version_num, statement_md, time_limit_ms, memory_limit_kb, created_by, created_at
FROM problem_versions
WHERE problem_id = sqlc.arg(problem_id)
ORDER BY version_num DESC;

-- name: ListProblemTestSets :many
SELECT id, problem_id, version_num, storage_key, archive_sha256, case_count, total_uncompressed_bytes, checker_type, checker_config, status, created_by, created_at
FROM test_sets
WHERE problem_id = sqlc.arg(problem_id)
ORDER BY version_num DESC;

-- name: GetProblemTestSetByID :one
SELECT id, problem_id, version_num, storage_key, archive_sha256, case_count, total_uncompressed_bytes, checker_type, checker_config, status, created_by, created_at
FROM test_sets
WHERE id = sqlc.arg(id)
  AND problem_id = sqlc.arg(problem_id);

-- name: SetTestSetChecker :exec
UPDATE test_sets
SET checker_type = sqlc.arg(checker_type),
    checker_config = sqlc.arg(checker_config)
WHERE id = sqlc.arg(id)
  AND problem_id = sqlc.arg(problem_id);

-- name: ListTestSetManifestsByProblem :many
SELECT
    tcm.testset_id,
    tcm.ordinal,
    tcm.is_sample,
    tcm.input_object_key,
    tcm.output_object_key,
    tcm.input_sha256,
    tcm.output_sha256,
    tcm.input_bytes,
    tcm.output_bytes
FROM test_case_manifests tcm
JOIN test_sets ts ON ts.id = tcm.testset_id
WHERE ts.problem_id = sqlc.arg(problem_id)
ORDER BY ts.version_num DESC, tcm.ordinal ASC;

-- name: ResetTestSetSamples :exec
UPDATE test_case_manifests
SET is_sample = FALSE
WHERE testset_id = sqlc.arg(testset_id);

-- name: MarkTestSetSamples :exec
UPDATE test_case_manifests
SET is_sample = TRUE
WHERE testset_id = sqlc.arg(testset_id)
  AND ordinal = ANY(sqlc.arg(ordinals)::int[]);

-- name: ActivateProblemTestSet :exec
UPDATE problems
SET active_testset_id = sqlc.arg(testset_id)
WHERE id = sqlc.arg(id);

-- name: SetAdminProblemVisibility :exec
UPDATE problems
SET visibility = sqlc.arg(visibility),
    published = (sqlc.arg(visibility)::text = 'PUBLIC')
WHERE id = sqlc.arg(id);

-- name: UpsertProblemTag :exec
INSERT INTO problem_tags (name, created_by)
VALUES (sqlc.arg(name), sqlc.narg(created_by))
ON CONFLICT (name) DO NOTHING;

-- name: CreateProblemTag :execrows
INSERT INTO problem_tags (name, created_by)
VALUES (sqlc.arg(name), sqlc.narg(created_by))
ON CONFLICT (name) DO NOTHING;

-- name: ListAdminTags :many
SELECT
    pt.name,
    (SELECT count(*)::int FROM problems p WHERE pt.name = ANY(p.tags)) AS problem_count,
    pt.created_at
FROM problem_tags pt
ORDER BY problem_count DESC, pt.name ASC;

-- name: CreateSolutionVerification :one
INSERT INTO solution_verifications (
    problem_id,
    problem_version_id,
    testset_id,
    requested_by,
    language,
    source_code,
    time_limit_ms,
    memory_limit_mb,
    total_count
)
VALUES (
    sqlc.arg(problem_id),
    sqlc.narg(problem_version_id),
    sqlc.arg(testset_id),
    sqlc.arg(requested_by),
    sqlc.arg(language),
    sqlc.arg(source_code),
    sqlc.arg(time_limit_ms),
    sqlc.arg(memory_limit_mb),
    sqlc.arg(total_count)
)
RETURNING id, problem_id, problem_version_id, testset_id, language, status, verdict, passed_count, total_count, max_time_ms, max_memory_kb, compile_log, judge_env_version, results_json, created_at, finished_at;

-- name: GetSolutionVerification :one
SELECT id, problem_id, problem_version_id, testset_id, language, status, verdict, passed_count, total_count, max_time_ms, max_memory_kb, compile_log, judge_env_version, results_json, created_at, finished_at
FROM solution_verifications
WHERE id = sqlc.arg(id)
  AND problem_id = sqlc.arg(problem_id);
