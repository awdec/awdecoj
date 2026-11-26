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

ADMIN_DB_URL="${ADMIN_DATABASE_URL:-${DATABASE_URL:-postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable}}"
COMPOSE_FILE="${BACKUP_COMPOSE_FILE:-infra/compose.yaml}"
PG_SERVICE="${BACKUP_PG_SERVICE:-postgres}"
DRILL_DB_NAME="${DRILL_DB_NAME:-modern_oj_restore_drill}"

WORK_DIR="$(mktemp -d)"
BACKUP_DIR="$WORK_DIR/backup"
RESTORE_OBJ_ROOT="$WORK_DIR/restored_objstore"
mkdir -p "$RESTORE_OBJ_ROOT"

cleanup() {
  run_admin_sql "DROP DATABASE IF EXISTS ${DRILL_DB_NAME} WITH (FORCE);" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

run_admin_sql() {
  local sql="$1"
  local base_admin_url
  base_admin_url="$(printf '%s' "$ADMIN_DB_URL" | sed -E 's|/[^/?]+(\?.*)?$|/postgres\1|')"
  if command -v psql >/dev/null 2>&1; then
    psql "$base_admin_url" -v ON_ERROR_STOP=1 -Atqc "$sql"
    return 0
  fi
  if command -v docker >/dev/null 2>&1 && [[ -f "$COMPOSE_FILE" ]]; then
    local container_admin_url
    container_admin_url="$(printf '%s' "$base_admin_url" | sed -E 's/@(127\.0\.0\.1|localhost)(:[0-9]+)?/@127.0.0.1:5432/')"
    docker compose -f "$COMPOSE_FILE" exec -T "$PG_SERVICE" psql "$container_admin_url" -v ON_ERROR_STOP=1 -Atqc "$sql"
    return 0
  fi
  echo "backup-drill: psql or docker compose postgres is required" >&2
  return 1
}

DRILL_DB_URL="$(printf '%s' "$ADMIN_DB_URL" | sed -E "s|/[^/?]+(\?.*)?$|/${DRILL_DB_NAME}\1|")"

echo "=== [Step 1] Full backup (pg_dump + objstore + SHA-256 manifest) ==="
BACKUP_DATABASE_URL="$ADMIN_DB_URL" bash scripts/backup-all.sh "$BACKUP_DIR"

echo "=== [Step 2] Provision empty drill DB (${DRILL_DB_NAME}) and empty objstore ==="
run_admin_sql "DROP DATABASE IF EXISTS ${DRILL_DB_NAME} WITH (FORCE);"
run_admin_sql "CREATE DATABASE ${DRILL_DB_NAME};"

echo "=== [Step 3] Restore into empty DB + empty objstore & cross-media reconcile ==="
OBJSTORE_DRIVER=file OBJSTORE_FILE_ROOT="$RESTORE_OBJ_ROOT" RESTORE_DATABASE_URL="$DRILL_DB_URL" \
  bash scripts/restore-all.sh "$BACKUP_DIR"

echo "=== [Step 4] Simulate wipe (reset drill DB + objstore) and verify clean re-restore ==="
rm -rf "$RESTORE_OBJ_ROOT" && mkdir -p "$RESTORE_OBJ_ROOT"
run_admin_sql "DROP DATABASE IF EXISTS ${DRILL_DB_NAME} WITH (FORCE);"
run_admin_sql "CREATE DATABASE ${DRILL_DB_NAME};"
OBJSTORE_DRIVER=file OBJSTORE_FILE_ROOT="$RESTORE_OBJ_ROOT" RESTORE_DATABASE_URL="$DRILL_DB_URL" \
  bash scripts/restore-all.sh "$BACKUP_DIR"

echo "=== [Step 5] Negative tamper check (corrupt manifest entry must exit non-zero) ==="
printf '\ncorrupt' >> "$BACKUP_DIR/objects_manifest.json"
if OBJSTORE_DRIVER=file OBJSTORE_FILE_ROOT="$RESTORE_OBJ_ROOT" RESTORE_DATABASE_URL="$DRILL_DB_URL" \
  bash scripts/restore-all.sh "$BACKUP_DIR" >/dev/null 2>&1; then
  echo "backup-drill: expected tampered backup restore to fail!" >&2
  exit 1
fi
echo "PASS negative_tamper_rejected"
echo "BACKUP_DRILL_PASS"
