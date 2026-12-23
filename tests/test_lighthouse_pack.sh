#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export events="$tmp/events" XDG_CACHE_HOME="$tmp"
docker() {
  echo "$*" >> "$events"
  case "$1 ${2:-}" in
    "image inspect") [[ $* != *go-judge* || -f $events.pulled ]] || return 1; echo linux/amd64 ;;
    "image save") echo "$*" ;;
    "buildx build") [[ -f ${!#}/Dockerfile.judge-rootfs || -f ${!#}/go.mod ]] || return 1 ;;
  esac
  return 0
}
timeout() {
  if [[ ${FAIL:-} == pull ]]; then return 124; fi
  touch "$events.pulled"
}
export -f docker timeout
if FAIL=pull bash scripts/lighthouse-pack.sh c0201f0; then exit 1; fi
[[ ! -e $events.pulled ]]
bash scripts/lighthouse-pack.sh c0201f0
[[ $(grep -c '^buildx build' "$events") == 4 ]]
cd "$(dirname "$(find "$tmp" -name SHA256SUMS -print -quit)")"
sha256sum -c SHA256SUMS
gzip -dc app.tar.gz | grep -q postgres
gzip -dc judge.tar.gz | grep -q go-judge
[[ $(cat REVISION) == c0201f0* ]]
echo PACK_TEST_OK
