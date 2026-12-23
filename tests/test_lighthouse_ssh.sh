#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
events=$(mktemp)
trap 'rm -f "$events"' EXIT
export events
ssh() {
  local body host=${@: -2:1} cmd=${!#}
  body=$(cat)
  bash -n <<<"$body" || return 1
  [[ $* == *ControlPath=none* && $* == *PreferredAuthentications=publickey* ]] || return 1
  echo "$host $cmd" >> "$events"
  [[ $host:$cmd != *"${FAIL:-never}"* ]]
}
export -f ssh
run() { bash scripts/lighthouse-ssh.sh "$@"; }
run --check
[[ $(wc -l < "$events") == 2 ]]
if FAIL='oj-judge:bash -seu -- check' run --apply; then exit 1; fi
if grep -q ' stage ' "$events"; then exit 1; fi
if FAIL='oj-app:bash -seu -- confirm' run --apply; then exit 1; fi
if grep -q ' stage judge' "$events"; then exit 1; fi
run --apply
[[ $(grep -c ' confirm judge' "$events") == 1 ]]
echo SSH_TEST_OK
