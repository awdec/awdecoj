-- name: CountJudgeActivityByHour :many
SELECT
    date_trunc('hour', finished_at)::timestamptz AS bucket,
    count(*)::bigint AS finished,
    count(*) FILTER (WHERE verdict = 'AC')::bigint AS accepted
FROM submissions
WHERE status = 'FINISHED'
  AND finished_at >= date_trunc('hour', now()) - make_interval(hours => sqlc.arg(hours)::int)
GROUP BY 1
ORDER BY 1;

-- name: CountQueuedSubmissions :one
SELECT count(*)::bigint
FROM submissions
WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING');
