-- ECNU 系列题目「题目来源」清理：年份提取为标签、追加 ECNU 标签、移除题面来源段落
-- 目标环境：Stable（oj_stable）。执行方式：单事务，任意断言失败整体回滚。
-- 参考实现：apps/api/internal/store/admin_problems.go UpdateAdminProblem
--   （新建不可变版本 + 更新 problems 镜像/标签/active_version_id + UpsertProblemTag + audit_logs）

BEGIN;

-- 1. 解析映射：以当前激活版本题面为准（与 problems.statement_md 已核对一致）
CREATE TEMP TABLE ecnu_cleanup AS
SELECT
    p.id AS problem_id,
    p.code,
    pv.id AS old_version_id,
    pv.time_limit_ms,
    pv.memory_limit_kb,
    (regexp_matches(pv.statement_md, '## 题目来源\n\n([^\n]+)\n?$'))[1] AS source_line,
    (regexp_matches(pv.statement_md, '## 题目来源\n\n([^\n]+)\n?$'))[1] ~ '(20[0-9]{2})' AS has_year,
    (regexp_matches((regexp_matches(pv.statement_md, '## 题目来源\n\n([^\n]+)\n?$'))[1], '(20[0-9]{2})'))[1] AS year,
    regexp_replace(pv.statement_md, '\n\n## 题目来源\n\n[^\n]+\n?$', '') AS new_statement
FROM problems p
JOIN problem_versions pv ON pv.id = p.active_version_id
WHERE p.code ILIKE 'ECNU%';

-- 2. 安全断言：数量、年份解析、清洗结果
DO $$
DECLARE
    n INT;
    bad INT;
BEGIN
    SELECT count(*) INTO n FROM ecnu_cleanup;
    IF n <> 51 THEN
        RAISE EXCEPTION 'expected 51 ECNU problems, got %', n;
    END IF;
    SELECT count(*) INTO bad FROM ecnu_cleanup
    WHERE NOT has_year
       OR year IS NULL
       OR source_line IS NULL
       OR new_statement = ''
       OR new_statement ILIKE '%题目来源%'
       OR new_statement = (SELECT statement_md FROM problem_versions WHERE id = old_version_id);
    IF bad <> 0 THEN
        RAISE EXCEPTION '% rows failed parsing/cleaning assertions', bad;
    END IF;
END $$;

-- 3. 新建不可变版本（版本号 = 当前最大 + 1，时空限制原样复制自激活版本）
CREATE TEMP TABLE ecnu_new_versions AS
WITH ins AS (
    INSERT INTO problem_versions (problem_id, version_num, statement_md, time_limit_ms, memory_limit_kb, created_by)
    SELECT
        c.problem_id,
        (SELECT COALESCE(MAX(v.version_num), 0) + 1 FROM problem_versions v WHERE v.problem_id = c.problem_id),
        c.new_statement,
        c.time_limit_ms,
        c.memory_limit_kb,
        '00000000-0000-0000-0000-000000000001'::uuid  -- admin
    FROM ecnu_cleanup c
    RETURNING id, problem_id
)
SELECT * FROM ins;

DO $$
BEGIN
    IF (SELECT count(*) FROM ecnu_new_versions) <> 51 THEN
        RAISE EXCEPTION 'expected 51 new versions';
    END IF;
END $$;

-- 4. 更新 problems：题面镜像、标签（原标签 + 年份 + ECNU，去重保序）、激活版本指针
UPDATE problems p
SET
    statement_md = c.new_statement,
    tags = (
        SELECT array_agg(u.t ORDER BY u.ord)
        FROM (
            SELECT DISTINCT ON (t) t, ord
            FROM unnest(p.tags || ARRAY[c.year, 'ECNU']) WITH ORDINALITY AS u(t, ord)
            ORDER BY t, ord
        ) u
    ),
    active_version_id = nv.id
FROM ecnu_cleanup c
JOIN ecnu_new_versions nv ON nv.problem_id = c.problem_id
WHERE p.id = c.problem_id;

-- 5. 标签注册表（镜像 UpsertProblemTag）
INSERT INTO problem_tags (name, created_by)
SELECT DISTINCT t, '00000000-0000-0000-0000-000000000001'::uuid
FROM ecnu_cleanup c, unnest(ARRAY[c.year, 'ECNU']) AS t
ON CONFLICT (name) DO NOTHING;

-- 6. 审计日志（镜像 recordAudit("admin.problem_updated")，request_id 标记本次为手工 SQL 运维）
INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, request_id, metadata)
SELECT
    '00000000-0000-0000-0000-000000000001'::uuid,
    'admin.problem_updated',
    'problem',
    c.problem_id::text,
    'manual-sql-ecnu-source-cleanup',
    jsonb_build_object(
        'activeVersionId', nv.id,
        'manual', true,
        'reason', 'ECNU 题目来源年份提取为标签、追加 ECNU 标签并移除题面「题目来源」段落'
    )
FROM ecnu_cleanup c
JOIN ecnu_new_versions nv ON nv.problem_id = c.problem_id;

-- 7. 提交前断言
DO $$
DECLARE
    bad INT;
BEGIN
    SELECT count(*) INTO bad
    FROM problems p
    JOIN ecnu_cleanup c ON c.problem_id = p.id
    WHERE p.statement_md ILIKE '%题目来源%'
       OR p.statement_md <> c.new_statement
       OR NOT (p.tags @> ARRAY[c.year, 'ECNU'])
       OR p.active_version_id IS NULL
       OR NOT EXISTS (
           SELECT 1 FROM problem_versions pv
           WHERE pv.id = p.active_version_id AND pv.statement_md = c.new_statement
       );
    IF bad <> 0 THEN
        RAISE EXCEPTION '% problems failed post-update assertions', bad;
    END IF;
END $$;

COMMIT;
