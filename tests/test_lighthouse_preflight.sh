#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ssh() {
  local body
  body=$(cat)
  bash -n <<<"$body" || return 1
  [[ $body == *'stat -c'* && $body != *'docker pull'* ]] || return 1
  echo "${@: -2:1}"
  [[ ${FAIL:-} != "${@: -2:1}" ]]
}
export -f ssh
out=$(bash scripts/lighthouse-preflight.sh)
[[ $out == *oj-app*oj-judge*PREFLIGHT_COLLECTED* ]]
if out=$(FAIL=oj-app bash scripts/lighthouse-preflight.sh); then exit 1; fi
[[ $out != *PREFLIGHT_COLLECTED* && $out != *oj-judge* ]]
echo PREFLIGHT_TEST_OK
