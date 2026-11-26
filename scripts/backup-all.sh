#!/usr/bin/env bash
set -euo pipefail
umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${1:-/var/backups/modern-oj/${STAMP}}"
DB_URL="${BACKUP_DATABASE_URL:-${DATABASE_URL:-postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable}}"
COMPOSE_FILE="${BACKUP_COMPOSE_FILE:-infra/compose.yaml}"
PG_SERVICE="${BACKUP_PG_SERVICE:-postgres}"

install -d -m 0700 "$BACKUP_DIR" "$BACKUP_DIR/db" "$BACKUP_DIR/objects"

DUMP_FILE="$BACKUP_DIR/db/modern_oj.dump"

run_pg_dump() {
  if command -v pg_dump >/dev/null 2>&1 && command -v pg_restore >/dev/null 2>&1; then
    pg_dump \
      --format=custom \
      --compress=9 \
      --no-owner \
      --no-privileges \
      --dbname="$DB_URL" \
      --file="$DUMP_FILE"
    pg_restore --list "$DUMP_FILE" >/dev/null
    return 0
  fi

  if command -v docker >/dev/null 2>&1 && [[ -f "$COMPOSE_FILE" ]]; then
    local container_db_url
    container_db_url="$(printf '%s' "$DB_URL" | sed -E 's/@(127\.0\.0\.1|localhost)(:[0-9]+)?/@127.0.0.1:5432/')"
    docker compose -f "$COMPOSE_FILE" exec -T "$PG_SERVICE" \
      pg_dump --format=custom --compress=9 --no-owner --no-privileges --dbname="$container_db_url" > "$DUMP_FILE"
    docker compose -f "$COMPOSE_FILE" exec -T "$PG_SERVICE" pg_restore --list < "$DUMP_FILE" >/dev/null
    return 0
  fi

  echo "backup-all: pg_dump/pg_restore (or running docker compose postgres) not found" >&2
  return 1
}

run_backup_tool() {
  if [[ -x /usr/local/bin/backup-tool ]]; then
    /usr/local/bin/backup-tool "$@"
    return 0
  fi
  go run ./apps/api/cmd/backup-tool "$@"
}

echo "[1/4] Dumping PostgreSQL to $DUMP_FILE ..."
run_pg_dump
chmod 0600 "$DUMP_FILE"

echo "[2/4] Syncing private object store and capturing DB stats ..."
run_backup_tool -mode=sync-objects -dir="$BACKUP_DIR" -database-url="$DB_URL"

echo "[3/4] Writing backup metadata ..."
cat > "$BACKUP_DIR/metadata.json" <<EOF
{
  "createdAtUtc": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "objstoreDriver": "${OBJSTORE_DRIVER:-file}"
}
EOF
chmod 0600 "$BACKUP_DIR/metadata.json"

echo "[4/4] Generating cross-media SHA-256 manifest ..."
(
  cd "$BACKUP_DIR"
  {
    sha256sum "db/modern_oj.dump" "db_snapshot_stats.json" "objects_manifest.json" "metadata.json"
    find "objects" -type f | LC_ALL=C sort | while IFS= read -r rel; do
      sha256sum "$rel"
    done
  } > "manifest.sha256"
  chmod 0600 "manifest.sha256"
)

echo "BACKUP_ALL_OK dir=$BACKUP_DIR"
