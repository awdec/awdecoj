package migrations

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

const (
	// DevMigratorPassword is the local development fallback password for oj_migrator.
	DevMigratorPassword = "oj_migrator_dev_password"
	// DevAppPassword is the local development fallback password for oj_app.
	DevAppPassword = "oj_app_dev_password"
	// DevWorkerPassword is the local development fallback password for oj_worker.
	DevWorkerPassword = "oj_worker_dev_password"
)

// RoleProvisionOptions controls idempotent provisioning of PostgreSQL least-privilege login roles.
type RoleProvisionOptions struct {
	AppEnv           string
	SchemaName       string
	MigratorPassword string
	AppPassword      string
	WorkerPassword   string
}

// ProvisionRoles ensures oj_migrator, oj_app, and oj_worker exist with LOGIN,
// non-superuser attributes, passwords, database CONNECT, and schema-level usage.
func ProvisionRoles(ctx context.Context, db *sql.DB, opts RoleProvisionOptions) error {
	migratorPW, err := resolveRolePassword(opts.AppEnv, "OJ_MIGRATOR_PASSWORD", opts.MigratorPassword, DevMigratorPassword)
	if err != nil {
		return err
	}
	appPW, err := resolveRolePassword(opts.AppEnv, "OJ_APP_PASSWORD", opts.AppPassword, DevAppPassword)
	if err != nil {
		return err
	}
	workerPW, err := resolveRolePassword(opts.AppEnv, "OJ_WORKER_PASSWORD", opts.WorkerPassword, DevWorkerPassword)
	if err != nil {
		return err
	}

	schemaName := strings.TrimSpace(opts.SchemaName)

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin role provisioning tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback()
	}()

	if _, err := tx.ExecContext(
		ctx,
		`SELECT pg_advisory_xact_lock(92847101),
		        set_config('oj.migrator_pw', $1, true),
		        set_config('oj.app_pw', $2, true),
		        set_config('oj.worker_pw', $3, true),
		        set_config('oj.target_schema', $4, true)`,
		migratorPW,
		appPW,
		workerPW,
		schemaName,
	); err != nil {
		return fmt.Errorf("stage role passwords: %w", err)
	}

	const script = `
DO $$
DECLARE
    target_db text := current_database();
    target_schema text := NULLIF(current_setting('oj.target_schema', true), '');
    legacy_table text;
BEGIN
    IF target_schema IS NULL THEN
        target_schema := current_schema();
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_migrator') THEN
        CREATE ROLE oj_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
    EXECUTE format(
        'ALTER ROLE oj_migrator WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L',
        current_setting('oj.migrator_pw')
    );

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_app') THEN
        CREATE ROLE oj_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
    EXECUTE format(
        'ALTER ROLE oj_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L',
        current_setting('oj.app_pw')
    );

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oj_worker') THEN
        CREATE ROLE oj_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
    EXECUTE format(
        'ALTER ROLE oj_worker WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L',
        current_setting('oj.worker_pw')
    );

    EXECUTE format('GRANT CONNECT ON DATABASE %I TO oj_migrator, oj_app, oj_worker', target_db);
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA %I TO oj_migrator', target_schema);
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO oj_app, oj_worker', target_schema);

    -- If tables have already been migrated under the admin/bootstrap owner, ensure runtime grants match.
    IF to_regclass(format('%I.submissions', target_schema)) IS NOT NULL THEN
        -- 旧库可能由初始化账号建表。GRANT ALL 不含 ALTER TABLE 所需的所有权。
        -- 只接管后续迁移需要 DDL 变更的初始化账号表，避免影响同一 schema 中其他对象。
        FOR legacy_table IN SELECT unnest(ARRAY['users', 'submissions']) LOOP
            IF EXISTS (
                SELECT 1 FROM pg_catalog.pg_tables
                WHERE schemaname = target_schema AND tablename = legacy_table
                  AND tableowner = current_user AND tableowner <> 'oj_migrator'
            ) THEN
                EXECUTE format('ALTER TABLE %I.%I OWNER TO oj_migrator', target_schema, legacy_table);
            END IF;
        END LOOP;

        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM PUBLIC, oj_worker, oj_app', target_schema);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM PUBLIC, oj_worker, oj_app', target_schema);
        EXECUTE format('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA %I TO oj_migrator', target_schema);
        EXECUTE format('GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA %I TO oj_migrator', target_schema);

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

        -- Newer migrations add their own grants. Reprovision them on restart when present,
        -- while remaining compatible with databases that have not applied 00016 yet.
        IF to_regclass(format('%I.daily_check_ins', target_schema)) IS NOT NULL THEN
            EXECUTE format('GRANT SELECT, INSERT ON %I.daily_check_ins TO oj_app', target_schema);
        END IF;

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
    END IF;
END
$$;
`
	if _, err := tx.ExecContext(ctx, script); err != nil {
		return fmt.Errorf("provision roles: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit role provisioning tx: %w", err)
	}
	return nil
}

func resolveRolePassword(appEnv, envVar, explicit, devDefault string) (string, error) {
	pw := strings.TrimSpace(explicit)
	if appEnv == "production" {
		if pw == "" || pw == devDefault {
			return "", fmt.Errorf("%s must be set to a non-default secret when APP_ENV=production", envVar)
		}
		return pw, nil
	}
	if pw == "" {
		return devDefault, nil
	}
	return pw, nil
}
