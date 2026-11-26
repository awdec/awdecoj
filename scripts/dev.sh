#!/usr/bin/env bash
# 一条命令启动本地开发环境：PostgreSQL + 迁移 + go-judge + Judge Worker + API + Web。
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

COMPOSE=(docker compose -f infra/compose.yaml)
API_ADDR="${API_ADDR:-127.0.0.1:8080}"
api_display_addr="$API_ADDR"
if [[ "$api_display_addr" == :* ]]; then
  api_display_addr="127.0.0.1${API_ADDR}"
fi
JUDGE_URL="${JUDGE_URL:-http://127.0.0.1:5050}"
GO_JUDGE_BIN="${GO_JUDGE_BIN:-$HOME/.local/opt/go-judge/go-judge}"

judge_running() {
  curl -fsS --max-time 1 "$JUDGE_URL/version" >/dev/null 2>&1
}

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

echo "==> 幂等引导开发态 admin 与邀请码"
OJ_ADMIN_PASSWORD="${OJ_ADMIN_PASSWORD:-admin_dev_password}" \
  go run ./apps/api/cmd/admin-bootstrap -if-pending --invites=3 --max-uses=10 --note="dev bootstrap"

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

REDIS_PORT="${REDIS_PORT:-6379}"
REDIS_IMAGE="${REDIS_IMAGE:-redis:7-alpine}"

redis_running() {
  (
    exec 3<>"/dev/tcp/127.0.0.1/${REDIS_PORT}"
    printf '*1\r\n$4\r\nPING\r\n' >&3
    IFS= read -r -t 1 reply <&3 || exit 1
    [[ "$reply" == +PONG* ]]
  ) >/dev/null 2>&1
}

wait_for_redis() {
  local label="$1"
  for i in $(seq 1 20); do
    if redis_running; then
      echo "    ${label} 已就绪（127.0.0.1:${REDIS_PORT}）"
      return 0
    fi
    sleep 0.5
  done
  echo "错误：${label} 未能在预期时间内就绪，请查看 /tmp/modern-oj-redis.log。" >&2
  exit 1
}

if redis_running; then
  echo "==> Redis 已在运行（127.0.0.1:${REDIS_PORT}）"
elif docker image inspect "$REDIS_IMAGE" >/dev/null 2>&1; then
  echo "==> 启动 Redis 容器（$REDIS_IMAGE）"
  "${COMPOSE[@]}" up -d redis
  wait_for_redis "Redis 容器"
elif command -v redis-server >/dev/null 2>&1; then
  echo "==> 启动本机 redis-server（127.0.0.1:${REDIS_PORT}）"
  redis-server --bind 127.0.0.1 --port "$REDIS_PORT" --save "" --appendonly no >/tmp/modern-oj-redis.log 2>&1 &
  pids+=("$!")
  wait_for_redis "本机 redis-server"
else
  echo "==> 未发现本地 $REDIS_IMAGE 镜像，启用内置 Go RESP2 服务（避免 Docker Hub 超时）"
  go run ./internal/redisclient/cmd/devredis -addr "127.0.0.1:${REDIS_PORT}" >/tmp/modern-oj-redis.log 2>&1 &
  pids+=("$!")
  wait_for_redis "内置 devredis"
fi
export REDIS_URL="${REDIS_URL:-redis://127.0.0.1:${REDIS_PORT}/0}"

judge_ready=false
if judge_running; then
  echo "==> go-judge 已在运行（$JUDGE_URL）"
  judge_ready=true
elif [ -x "$GO_JUDGE_BIN" ]; then
  echo "==> 启动 go-judge（$JUDGE_URL）"
  "$(dirname "${BASH_SOURCE[0]}")/run-go-judge.sh" >/tmp/modern-oj-go-judge.log 2>&1 &
  judge_pid="$!"
  pids+=("$judge_pid")
  for i in $(seq 1 30); do
    if judge_running; then
      judge_ready=true
      echo "    go-judge 已就绪"
      break
    fi
    if ! kill -0 "$judge_pid" 2>/dev/null; then
      echo "错误：go-judge 启动失败，请查看 /tmp/modern-oj-go-judge.log。" >&2
      exit 1
    fi
    sleep 1
  done
  if [ "$judge_ready" = false ]; then
    echo "错误：go-judge 在 30 秒内未就绪，请查看 /tmp/modern-oj-go-judge.log。" >&2
    exit 1
  fi
else
  echo "警告：未找到 go-judge（$GO_JUDGE_BIN），将跳过 Judge Worker。" >&2
  echo "      按 infra/judge/README.md 安装，或设置 GO_JUDGE_BIN。" >&2
fi

if [ "$judge_ready" = true ]; then
  if [ ! -x /usr/bin/g++ ]; then
    echo "错误：未找到 /usr/bin/g++，无法编译 C++20；Ubuntu 请安装 build-essential。" >&2
    exit 1
  fi
  echo "==> 启动 Judge Worker"
  go run ./services/judge-worker/cmd/worker &
  pids+=("$!")
else
  echo "警告：提交会保持 PENDING，直到 go-judge 与 Worker 启动。" >&2
fi

echo "==> 启动 API（http://${api_display_addr}）"
go run ./apps/api/cmd/api &
pids+=("$!")

echo "==> 启动 Web（http://127.0.0.1:5173）"
pnpm --dir apps/web dev &
pids+=("$!")

echo
echo "开发环境已启动。按 Ctrl-C 停止 Worker/API/Web（PostgreSQL 容器保留，可用 make dev-down 停止）。"
wait
