#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup-dir> [--force-clean]" >&2
  exit 1
fi

BACKUP_DIR="$1"
FORCE_CLEAN="${ALLOW_NONEMPTY_RESTORE:-0}"
if [[ "${2:-}" == "--force-clean" ]]; then
  FORCE_CLEAN=1
fi

DB_URL="${RESTORE_DATABASE_URL:-${DATABASE_URL:-postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable}}"
COMPOSE_FILE="${BACKUP_COMPOSE_FILE:-infra/compose.yaml}"
PG_SERVICE="${BACKUP_PG_SERVICE:-postgres}"
DUMP_FILE="$BACKUP_DIR/db/modern_oj.dump"

if [[ ! -d "$BACKUP_DIR" || ! -f "$BACKUP_DIR/manifest.sha256" || ! -f "$DUMP_FILE" ]]; then
  echo "restore-all: invalid backup directory $BACKUP_DIR" >&2
  exit 1
fi

run_psql_scalar() {
  local sql="$1"
  if command -v psql >/dev/null 2>&1; then
    psql "$DB_URL" -Atqc "$sql"
    return 0
  fi
  if command -v docker >/dev/null 2>&1 && [[ -f "$COMPOSE_FILE" ]]; then
    local container_db_url
    container_db_url="$(printf '%s' "$DB_URL" | sed -E 's/@(127\.0\.0\.1|localhost)(:[0-9]+)?/@127.0.0.1:5432/')"
    docker compose -f "$COMPOSE_FILE" exec -T "$PG_SERVICE" psql "$container_db_url" -Atqc "$sql"
    return 0
  fi
  echo "restore-all: psql (or running docker compose postgres) not found" >&2
  return 1
}

run_pg_restore() {
  if command -v pg_restore >/dev/null 2>&1; then
    if [[ "$FORCE_CLEAN" == "1" ]]; then
      pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$DB_URL" "$DUMP_FILE"
    else
      pg_restore --no-owner --no-privileges --exit-on-error --dbname="$DB_URL" "$DUMP_FILE"
    fi
    return 0
  fi

  if command -v docker >/dev/null 2>&1 && [[ -f "$COMPOSE_FILE" ]]; then
    local container_db_url
    container_db_url="$(printf '%s' "$DB_URL" | sed -E 's/@(127\.0\.0\.1|localhost)(:[0-9]+)?/@127.0.0.1:5432/')"
    if [[ "$FORCE_CLEAN" == "1" ]]; then
      docker compose -f "$COMPOSE_FILE" exec -T "$PG_SERVICE" \
        pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$container_db_url" < "$DUMP_FILE"
    else
      docker compose -f "$COMPOSE_FILE" exec -T "$PG_SERVICE" \
        pg_restore --no-owner --no-privileges --exit-on-error --dbname="$container_db_url" < "$DUMP_FILE"
    fi
    return 0
  fi

  echo "restore-all: pg_restore (or running docker compose postgres) not found" >&2
  return 1
}

run_backup_tool() {
  if [[ -x /usr/local/bin/backup-tool ]]; then
    /usr/local/bin/backup-tool "$@"
    return 0
  fi
  go run ./apps/api/cmd/backup-tool "$@"
}

echo "[1/5] Verifying backup SHA-256 manifest ..."
(cd "$BACKUP_DIR" && sha256sum -c "manifest.sha256" >/dev/null)

echo "[2/5] Checking target database readiness ..."
EXISTING_GOOSE="$(run_psql_scalar "SELECT COALESCE(to_regclass('public.goose_db_version')::text, '')")"
if [[ -n "$EXISTING_GOOSE" && "$FORCE_CLEAN" != "1" ]]; then
  echo "restore-all: target database is non-empty (goose_db_version exists); pass --force-clean or use an empty database" >&2
  exit 1
fi

echo "[3/5] Restoring PostgreSQL database ..."
run_pg_restore

echo "[4/5] Restoring private object storage ..."
run_backup_tool -mode=restore-objects -dir="$BACKUP_DIR" -database-url="$DB_URL"

echo "[5/5] Running cross-media SHA-256 and table count reconciliation ..."
run_backup_tool -mode=reconcile -dir="$BACKUP_DIR" -database-url="$DB_URL" -require-dump=true

echo "RESTORE_ALL_OK dir=$BACKUP_DIR"
