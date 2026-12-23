#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker() {
  case "$1" in
    info|compose|buildx|image) return 0 ;;
    *) return 1 ;;
  esac
}
curl() { echo 200; }
timeout() {
  if [[ $* == *imagetools* ]]; then return 0; fi
  if [[ $* == *postgres* ]]; then return 124; fi
  echo 'https://user:private@proxy/manifest: toomanyrequests: secret-token' >&2
  return 1
}
export -f docker curl timeout
output=$(bash scripts/lighthouse-build-check.sh)
[[ $output == *TIMEOUT* && $output == *RATE_LIMIT* && $output == *BUILDX_OK* ]]
[[ $output != *private* && $output != *secret-token* ]]
echo BUILD_CHECK_TEST_OK
