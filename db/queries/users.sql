-- name: GetUserByUsername :one
SELECT id, username, email, display_name, bio, password_hash, status, invite_code_id, is_legacy_anon, created_at, updated_at, avatar_id
FROM users
WHERE username = sqlc.arg(username);

-- name: GetUserByID :one
SELECT id, username, email, display_name, bio, password_hash, status, invite_code_id, is_legacy_anon, created_at, updated_at, avatar_id
FROM users
WHERE id = sqlc.arg(id);

-- name: GetUserByEmail :one
SELECT id, username, email, display_name, bio, password_hash, status, invite_code_id, is_legacy_anon, created_at, updated_at, avatar_id
FROM users
WHERE lower(email) = lower(sqlc.arg(email));

-- name: ListUserRoles :many
SELECT role
FROM user_roles
WHERE user_id = sqlc.arg(user_id);

-- name: CreateUser :one
INSERT INTO users (username, email, display_name, password_hash, status, invite_code_id)
VALUES (
    sqlc.arg(username),
    sqlc.narg(email),
    sqlc.arg(display_name),
    sqlc.arg(password_hash),
    'ACTIVE',
    sqlc.narg(invite_code_id)
)
RETURNING id, username, email, display_name, bio, password_hash, status, invite_code_id, is_legacy_anon, created_at, updated_at, avatar_id;

-- name: UpdateUserProfile :one
UPDATE users
SET display_name = sqlc.arg(display_name),
    email = sqlc.narg(email),
    bio = sqlc.arg(bio),
    avatar_id = COALESCE(sqlc.narg(avatar_id)::smallint, avatar_id),
    updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, username, email, display_name, bio, password_hash, status, invite_code_id, is_legacy_anon, created_at, updated_at, avatar_id;

-- name: UpdateUserPassword :execrows
UPDATE users
SET password_hash = sqlc.arg(password_hash),
    updated_at = now()
WHERE id = sqlc.arg(id);

-- name: UpdateUserStatus :execrows
UPDATE users
SET status = sqlc.arg(status),
    updated_at = now()
WHERE id = sqlc.arg(id);

-- name: ListUsers :many
SELECT id, username, email, display_name, bio, password_hash, status, invite_code_id, is_legacy_anon, created_at, updated_at, avatar_id
FROM users
ORDER BY created_at DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountUsers :one
SELECT count(*)::int FROM users;

-- name: SetUserRoles :exec
INSERT INTO user_roles (user_id, role)
SELECT sqlc.arg(user_id), unnest(sqlc.arg(roles)::text[])
ON CONFLICT (user_id, role) DO NOTHING;

-- name: LockAdminMutations :exec
-- Serializes admin status/role changes so the last-admin check cannot race.
SELECT pg_advisory_xact_lock(hashtext('modern_oj:admin_mutations'));

-- name: CountActiveAdmins :one
SELECT count(*)::int
FROM users u
JOIN user_roles r ON r.user_id = u.id AND r.role = 'admin'
WHERE u.status = 'ACTIVE';

-- name: DeleteUserRoles :exec
DELETE FROM user_roles
WHERE user_id = sqlc.arg(user_id);

-- name: CreateSession :one
INSERT INTO user_sessions (user_id, token_hash, user_agent, ip_prefix, expires_at)
VALUES (
    sqlc.arg(user_id),
    sqlc.arg(token_hash),
    sqlc.arg(user_agent),
    sqlc.arg(ip_prefix),
    sqlc.arg(expires_at)
)
RETURNING id, user_id, token_hash, user_agent, ip_prefix, expires_at, revoked_at, created_at;

-- name: GetSessionByTokenHash :one
SELECT id, user_id, token_hash, user_agent, ip_prefix, expires_at, revoked_at, created_at
FROM user_sessions
WHERE token_hash = sqlc.arg(token_hash)
  AND revoked_at IS NULL
  AND expires_at > now();

-- name: RevokeSession :execrows
UPDATE user_sessions
SET revoked_at = now()
WHERE id = sqlc.arg(id) AND revoked_at IS NULL;

-- name: ExtendSession :execrows
UPDATE user_sessions
SET expires_at = sqlc.arg(expires_at)
WHERE id = sqlc.arg(id)
  AND revoked_at IS NULL
  AND expires_at < sqlc.arg(expires_at);

-- name: RevokeOtherSessions :execrows
UPDATE user_sessions
SET revoked_at = now()
WHERE user_id = sqlc.arg(user_id)
  AND id != sqlc.arg(current_session_id)
  AND revoked_at IS NULL;

-- name: RevokeAllUserSessions :execrows
UPDATE user_sessions
SET revoked_at = now()
WHERE user_id = sqlc.arg(user_id) AND revoked_at IS NULL;

-- name: ConsumeInvitationCode :one
UPDATE invitation_codes
SET used_count = used_count + 1
WHERE code = sqlc.arg(code)
  AND disabled_at IS NULL
  AND (expires_at IS NULL OR expires_at > now())
  AND (max_uses = 0 OR used_count < max_uses)
RETURNING id, code, note, max_uses, used_count, expires_at, disabled_at, created_by, created_at;

-- name: GetInvitationByCode :one
SELECT id, code, note, max_uses, used_count, expires_at, disabled_at, created_by, created_at
FROM invitation_codes
WHERE code = sqlc.arg(code);

-- name: GetInvitationByID :one
SELECT id, code, note, max_uses, used_count, expires_at, disabled_at, created_by, created_at
FROM invitation_codes
WHERE id = sqlc.arg(id);

-- name: CreateInvitation :one
INSERT INTO invitation_codes (code, note, max_uses, expires_at, created_by)
VALUES (
    sqlc.arg(code),
    sqlc.arg(note),
    sqlc.arg(max_uses),
    sqlc.narg(expires_at),
    sqlc.narg(created_by)
)
RETURNING id, code, note, max_uses, used_count, expires_at, disabled_at, created_by, created_at;

-- name: UpdateInvitation :one
UPDATE invitation_codes
SET note = sqlc.arg(note),
    max_uses = sqlc.arg(max_uses),
    expires_at = sqlc.narg(expires_at),
    disabled_at = sqlc.narg(disabled_at)
WHERE id = sqlc.arg(id)
RETURNING id, code, note, max_uses, used_count, expires_at, disabled_at, created_by, created_at;

-- name: ListInvitations :many
SELECT id, code, note, max_uses, used_count, expires_at, disabled_at, created_by, created_at
FROM invitation_codes
ORDER BY created_at DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountInvitations :one
SELECT count(*)::int FROM invitation_codes;

-- name: CreateAuditLog :one
INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, request_id, metadata)
VALUES (
    sqlc.narg(actor_user_id),
    sqlc.arg(action),
    sqlc.arg(target_type),
    sqlc.arg(target_id),
    sqlc.arg(request_id),
    sqlc.arg(metadata)
)
RETURNING id, actor_user_id, action, target_type, target_id, request_id, metadata, created_at;

-- name: ListProblemProgressForUser :many
SELECT
    s.problem_id,
    bool_or(s.status = 'FINISHED' AND s.verdict = 'AC')::bool AS solved
FROM submissions s
WHERE s.user_id = sqlc.arg(user_id)
GROUP BY s.problem_id;

-- name: GetUserProfileStats :one
SELECT
    count(*)::int AS total_submissions,
    count(*) FILTER (WHERE s.verdict = 'AC')::int AS accepted_submissions,
    count(DISTINCT s.problem_id) FILTER (WHERE s.verdict = 'AC')::int AS solved_problems,
    count(DISTINCT s.problem_id)::int AS attempted_problems,
    count(DISTINCT s.problem_id) FILTER (WHERE s.verdict = 'AC' AND p.difficulty = 'easy')::int AS solved_easy,
    count(DISTINCT s.problem_id) FILTER (WHERE s.verdict = 'AC' AND p.difficulty = 'medium')::int AS solved_medium,
    count(DISTINCT s.problem_id) FILTER (WHERE s.verdict = 'AC' AND p.difficulty = 'hard')::int AS solved_hard
FROM submissions s
LEFT JOIN problems p ON p.id = s.problem_id
WHERE s.user_id = sqlc.arg(user_id)
  AND (sqlc.arg(judge_mode)::text = '' OR s.judge_mode = sqlc.arg(judge_mode)::text);

-- name: ListUserLanguageStats :many
SELECT language, count(*)::int AS count
FROM submissions
WHERE user_id = sqlc.arg(user_id)
GROUP BY language
ORDER BY count DESC;

-- name: ListUserHeatmap :many
SELECT
    date_trunc('day', created_at)::date AS date,
    count(*)::int AS count
FROM submissions
WHERE user_id = sqlc.arg(user_id)
  AND created_at >= now() - interval '365 days'
GROUP BY date_trunc('day', created_at)::date
ORDER BY date;

-- name: ListRecentSubmissionsForUser :many
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.user_id = sqlc.arg(user_id)
  AND (sqlc.arg(judge_mode)::text = '' OR s.judge_mode = sqlc.arg(judge_mode)::text)
ORDER BY s.created_at DESC, s.id DESC
LIMIT sqlc.arg(row_limit)::int;

-- name: ListSubmissionsForUser :many
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.user_id = sqlc.arg(user_id)
  AND (sqlc.arg(problem_slug)::text = '' OR p.slug = sqlc.arg(problem_slug)::text)
  AND (
    sqlc.arg(problem_query)::text = ''
    OR UPPER(p.code) = UPPER(sqlc.arg(problem_query)::text)
  )
  AND (sqlc.arg(verdict)::text = '' OR s.verdict = sqlc.arg(verdict)::text)
  AND (sqlc.arg(language)::text = '' OR s.language = sqlc.arg(language)::text)
  AND (sqlc.arg(username)::text = '' OR u.username = sqlc.arg(username)::text)
ORDER BY s.created_at DESC, s.id DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: CountSubmissionsForUser :one
SELECT count(*)::int
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.user_id = sqlc.arg(user_id)
  AND (sqlc.arg(problem_slug)::text = '' OR p.slug = sqlc.arg(problem_slug)::text)
  AND (
    sqlc.arg(problem_query)::text = ''
    OR UPPER(p.code) = UPPER(sqlc.arg(problem_query)::text)
  )
  AND (sqlc.arg(verdict)::text = '' OR s.verdict = sqlc.arg(verdict)::text)
  AND (sqlc.arg(language)::text = '' OR s.language = sqlc.arg(language)::text)
  AND (sqlc.arg(username)::text = '' OR u.username = sqlc.arg(username)::text);

-- name: GetSubmissionForUser :one
SELECT
    s.id,
    u.username,
    s.problem_id,
    p.code AS problem_code,
    p.slug AS problem_slug,
    p.title AS problem_title,
    s.language,
    s.source_code,
    s.status,
    s.verdict,
    s.judge_mode,
    s.passed_count,
    s.score,
    s.total_count,
    s.current_case,
    s.time_ms,
    s.memory_kb,
    s.compile_log,
    s.judge_env_version,
    s.created_at,
    s.finished_at
FROM submissions s
JOIN problems p ON p.id = s.problem_id
JOIN users u ON u.id = s.user_id
WHERE s.id = sqlc.arg(id) AND s.user_id = sqlc.arg(user_id);

-- name: GetSampleRunForUser :one
SELECT
    id,
    problem_id,
    language,
    status,
    verdict,
    compile_log,
    results_json,
    created_at,
    finished_at
FROM sample_runs
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id);

-- name: AcquireUserSubmitQuotaLock :exec
-- Serializes per-user submission quota checks so concurrent requests cannot exceed in-flight or daily limits.
SELECT pg_advisory_xact_lock(hashtext('submit_quota:' || sqlc.arg(user_id)::text));

-- name: CountUserInFlightSubmissions :one
SELECT count(*)::int
FROM submissions
WHERE user_id = sqlc.arg(user_id)
  AND status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING')
  AND queue_priority <> 'rejudge';

-- name: CountUserDailySubmissions :one
SELECT count(*)::int
FROM submissions
WHERE user_id = sqlc.arg(user_id)
  AND created_at >= sqlc.arg(since);

-- 两种任务都对题目加共享行锁，允许并发创建，同时与归档、切换版本互斥。
-- name: CreateSubmissionForUser :one
INSERT INTO submissions (
    problem_id,
    language,
    judge_mode,
    source_code,
    user_id,
    session_token_hash,
    problem_version_id,
    testset_id,
    status,
    total_count
)
SELECT
    p.id,
    sqlc.arg(language),
    COALESCE(NULLIF(sqlc.arg(judge_mode)::text, ''), 'icpc'),
    sqlc.arg(source_code),
    sqlc.arg(user_id),
    '',
    p.active_version_id,
    p.active_testset_id,
    'PENDING',
    COALESCE((SELECT ts.case_count FROM test_sets ts WHERE ts.id = p.active_testset_id), 0)
FROM problems p
WHERE p.id = sqlc.arg(problem_id) AND p.published AND p.visibility = 'PUBLIC'
FOR SHARE OF p
RETURNING id, status, total_count, created_at,
    (SELECT u.username FROM users u WHERE u.id = submissions.user_id) AS username;

-- name: CreateSampleRunForUser :one
INSERT INTO sample_runs (
    problem_id,
    user_id,
    session_token_hash,
    language,
    source_code,
    custom_input,
    status
)
SELECT
    p.id,
    sqlc.arg(user_id),
    '',
    sqlc.arg(language),
    sqlc.arg(source_code),
    sqlc.narg(custom_input),
    'PENDING'
FROM problems p
WHERE p.id = sqlc.arg(problem_id) AND p.published AND p.visibility = 'PUBLIC'
FOR SHARE OF p
RETURNING id, status, created_at;
