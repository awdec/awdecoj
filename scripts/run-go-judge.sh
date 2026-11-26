#!/usr/bin/env bash
# 仅用于本地开发：启动 criyle/go-judge。
# 生产环境必须使用独立 Judge 主机/VM，并完成网络、cgroup、seccomp 与文件系统加固。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GO_JUDGE_BIN="${GO_JUDGE_BIN:-$HOME/.local/opt/go-judge/go-judge}"
JUDGE_ADDR="${JUDGE_ADDR:-127.0.0.1:5050}"

if [ ! -x "$GO_JUDGE_BIN" ]; then
  echo "错误：未找到 go-judge 可执行文件：$GO_JUDGE_BIN" >&2
  echo "请按 infra/judge/README.md 下载，或设置 GO_JUDGE_BIN。" >&2
  exit 1
fi

cd "$ROOT/infra/judge"
exec "$GO_JUDGE_BIN" \
  -no-fallback \
  -file-timeout 10m \
  -http-addr "$JUDGE_ADDR" \
  -mount-conf "$ROOT/infra/judge/mount.yaml" \
  "$@"
