-- name: LockDailyCheckInUser :exec
SELECT pg_advisory_xact_lock(hashtext('daily_check_in:' || $1::text));

-- name: InsertDailyCheckIn :execrows
INSERT INTO daily_check_ins (
    user_id,
    check_in_date,
    checked_at,
    fortune,
    quote_id,
    quote_content,
    quote_source
)
VALUES (
    sqlc.arg(user_id),
    to_date(sqlc.arg(check_in_date), 'YYYY-MM-DD'),
    sqlc.arg(checked_at),
    sqlc.arg(fortune),
    sqlc.arg(quote_id),
    sqlc.arg(quote_content),
    sqlc.arg(quote_source)
)
ON CONFLICT (user_id, check_in_date) DO NOTHING;

-- name: ListDailyCheckInsByUser :many
SELECT
    to_char(check_in_date, 'YYYY-MM-DD') AS check_in_date,
    checked_at,
    fortune,
    quote_id,
    quote_content,
    quote_source
FROM daily_check_ins
WHERE user_id = sqlc.arg(user_id)
ORDER BY check_in_date DESC;
