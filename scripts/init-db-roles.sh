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

if [[ -x /usr/local/bin/migrate ]]; then
  exec /usr/local/bin/migrate -init-roles
fi

exec go run ./apps/api/cmd/migrate -init-roles
