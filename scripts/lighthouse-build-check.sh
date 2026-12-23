#!/usr/bin/env bash
# 本机检查，不拉取镜像层、不安装软件。
set -euo pipefail
cd "$(dirname "$0")/.."
git rev-parse --verify 'v1.0.6^{commit}' >/dev/null
df -h . | tail -1
docker compose version || echo 'Compose 不可用'
buildx=no
if docker buildx version; then buildx=yes; else echo 'Buildx 不可用'; fi
engine=(docker)
if ! docker info >/dev/null 2>&1; then engine=(sudo -n docker); fi
if "${engine[@]}" info --format 'Docker={{.ServerVersion}} {{.Architecture}}' 2>/dev/null; then
  "${engine[@]}" image ls --format '{{.Repository}}:{{.Tag}}' |
    grep -E '^(golang|alpine|node|ubuntu|nginx|busybox|postgres|redis|criyle/go-judge):' || true
else
  echo 'Docker 引擎不可访问（若需要 sudo，先执行 sudo -v 再重试）'
fi
for url in https://registry-1.docker.io/v2/ https://auth.docker.io/token https://proxy.golang.org/ https://registry.npmjs.org/; do
  if status=$(curl -q -s -o /dev/null -w '%{http_code}' --connect-timeout 5 --max-time 10 "$url"); then
    echo "$url HTTP $status"
  else
    echo "$url UNREACHABLE"
  fi
done
# 禁止直接输出错误原文，代理 URL 和认证响应中可能含凭据。
probe_manifest() {
  local ref=$1 backend=$2 err rc reason
  shift 2
  if err=$(timeout -k 3s 25s "$@" "$ref" 2>&1 >/dev/null); then
    echo "$ref ${backend}_OK"
    return
  else
    rc=$?
  fi
  case "$rc:${err,,}" in
    124:*|137:*|*timeout*|*"deadline exceeded"*) reason=TIMEOUT ;;
    *toomanyrequests*|*"too many requests"*|*429*) reason=RATE_LIMIT ;;
    *proxyconnect*|*"proxy authentication"*) reason=PROXY ;;
    *"no such host"*|*"name resolution"*) reason=DNS ;;
    *x509*|*certificate*) reason=TLS_CERT ;;
    *"manifest unknown"*|*"no such manifest"*|*"not found"*) reason=NOT_FOUND ;;
    *"permission denied"*docker.sock*) reason=DOCKER_SOCKET ;;
    *unauthorized*|*denied*|*401*|*403*) reason=AUTH ;;
    *"connection reset"*|*"connection refused"*|*"network is unreachable"*|*eof*) reason=CONNECTION ;;
    *) reason=OTHER ;;
  esac
  echo "$ref ${backend}_FAILED $reason exit=$rc"
}
echo '代理变量（仅显示名称）'
for name in HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY http_proxy https_proxy all_proxy no_proxy; do
  if [[ -n ${!name:-} ]]; then echo "$name=set"; fi
done
echo '检查镜像清单（不下载镜像层）'
pids=()
for ref in postgres:18-alpine criyle/go-judge:v1.14.1; do
  probe_manifest "$ref" MANIFEST docker manifest inspect &
  pids+=("$!")
  if [[ $buildx == yes ]]; then
    probe_manifest "$ref" BUILDX docker buildx imagetools inspect &
    pids+=("$!")
  fi
done
for pid in "${pids[@]}"; do wait "$pid"; done
