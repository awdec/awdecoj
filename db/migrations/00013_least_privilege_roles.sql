-- +goose Up
-- +goose StatementBegin
DO $$
DECLARE
    target_schema text := current_schema();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_migrator') THEN
        CREATE ROLE oj_migrator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_app') THEN
        CREATE ROLE oj_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_worker') THEN
        CREATE ROLE oj_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;

    -- Schema usage & DDL ownership scope
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM PUBLIC, oj_worker, oj_app', target_schema);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM PUBLIC, oj_worker, oj_app', target_schema);
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA %I TO oj_migrator', target_schema);
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO oj_app, oj_worker', target_schema);

    -- Migrator: full DDL/DML on schema objects
    EXECUTE format('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA %I TO oj_migrator', target_schema);
    EXECUTE format('GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA %I TO oj_migrator', target_schema);

    -- Future objects created by oj_migrator default to deny until explicitly granted
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE oj_migrator IN SCHEMA %I REVOKE ALL ON TABLES FROM PUBLIC, oj_worker, oj_app', target_schema);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE oj_migrator IN SCHEMA %I REVOKE ALL ON SEQUENCES FROM PUBLIC, oj_worker, oj_app', target_schema);

    -- API runtime role (oj_app): no DDL, no DELETE on audit/users/sessions/invites/submissions
    EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE ON %I.problems, %I.test_sets, %I.test_case_manifests, %I.submissions, %I.judge_attempts, %I.rejudge_batches, %I.users, %I.user_sessions, %I.invitation_codes TO oj_app',
        target_schema, target_schema, target_schema, target_schema, target_schema, target_schema, target_schema, target_schema, target_schema
    );
    EXECUTE format(
        'GRANT SELECT, INSERT ON %I.problem_versions, %I.problem_tags, %I.sample_runs, %I.solution_verifications, %I.audit_logs TO oj_app',
        target_schema, target_schema, target_schema, target_schema, target_schema
    );
    EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON %I.outbox_events, %I.user_roles TO oj_app',
        target_schema, target_schema
    );
    EXECUTE format(
        'GRANT SELECT ON %I.test_cases, %I.submission_test_results, %I.goose_db_version TO oj_app',
        target_schema, target_schema, target_schema
    );
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO oj_app', target_schema);

    -- Judge worker role (oj_worker): strictly isolated from users, sessions, invites, audit logs, outbox, legacy test_cases
    EXECUTE format(
        'GRANT SELECT ON %I.problems, %I.problem_versions, %I.test_sets, %I.test_case_manifests TO oj_worker',
        target_schema, target_schema, target_schema, target_schema
    );
    EXECUTE format(
        'GRANT SELECT, UPDATE ON %I.submissions, %I.rejudge_batches, %I.solution_verifications TO oj_worker',
        target_schema, target_schema, target_schema
    );
    EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE ON %I.judge_attempts TO oj_worker',
        target_schema
    );
    EXECUTE format(
        'GRANT SELECT, INSERT, DELETE ON %I.submission_test_results TO oj_worker',
        target_schema
    );
    EXECUTE format(
        'GRANT SELECT, UPDATE, DELETE ON %I.sample_runs TO oj_worker',
        target_schema
    );
END
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
DECLARE
    target_schema text := current_schema();
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_worker') THEN
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM oj_worker', target_schema);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM oj_worker', target_schema);
        EXECUTE format('REVOKE ALL ON SCHEMA %I FROM oj_worker', target_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_app') THEN
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM oj_app', target_schema);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM oj_app', target_schema);
        EXECUTE format('REVOKE ALL ON SCHEMA %I FROM oj_app', target_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_migrator') THEN
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE oj_migrator IN SCHEMA %I REVOKE ALL ON TABLES FROM PUBLIC, oj_worker, oj_app', target_schema);
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE oj_migrator IN SCHEMA %I REVOKE ALL ON SEQUENCES FROM PUBLIC, oj_worker, oj_app', target_schema);
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM oj_migrator', target_schema);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM oj_migrator', target_schema);
        EXECUTE format('REVOKE ALL ON SCHEMA %I FROM oj_migrator', target_schema);
    END IF;
END
$$;
-- +goose StatementEnd
