#!/usr/bin/env bash
# 一条命令启动本地开发环境：PostgreSQL + Go API + Vite Web。
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

COMPOSE=(docker compose -f infra/compose.yaml)
API_ADDR="${API_ADDR:-:8080}"

if ! command -v docker >/dev/null 2>&1; then
  echo "错误：未找到 docker，请先安装 Docker 与 Compose v2。" >&2
  exit 1
fi

if ! command -v go >/dev/null 2>&1; then
  echo "错误：未找到 go，请先安装 Go 1.27+。" >&2
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "错误：未找到 pnpm，请先安装 pnpm。" >&2
  exit 1
fi

node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "${node_major}" -lt 24 ]; then
  echo "错误：需要 Node.js 24+，当前为 $(node --version 2>/dev/null || echo unknown)。" >&2
  exit 1
fi

echo "==> 启动 PostgreSQL"
"${COMPOSE[@]}" up -d postgres

echo "==> 等待 PostgreSQL 就绪"
for i in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T postgres pg_isready -U "${POSTGRES_USER:-oj}" -d "${POSTGRES_DB:-modern_oj}" >/dev/null 2>&1; then
    echo "    PostgreSQL 已就绪"
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "错误：PostgreSQL 在 60 秒内未就绪，请查看 make db-logs。" >&2
    exit 1
  fi
  sleep 1
done

echo "==> 应用数据库迁移"
go run ./apps/api/cmd/migrate

pids=()
kill_tree() {
  local pid="$1"
  local child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill -TERM "$pid" 2>/dev/null || true
}

cleanup() {
  trap - EXIT INT TERM
  if [ "${#pids[@]}" -gt 0 ]; then
    for pid in "${pids[@]}"; do
      kill_tree "$pid"
    done
    wait "${pids[@]}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "==> 启动 API（http://127.0.0.1${API_ADDR}）"
go run ./apps/api/cmd/api &
pids+=("$!")

echo "==> 启动 Web（http://127.0.0.1:5173）"
pnpm --dir apps/web dev &
pids+=("$!")

echo
echo "开发环境已启动。按 Ctrl-C 停止 API 与 Web（PostgreSQL 容器保留，可用 make dev-down 停止）。"
wait
