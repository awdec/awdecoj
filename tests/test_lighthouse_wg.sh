#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
events=$(mktemp)
trap 'rm -f "$events"' EXIT
export events
ssh() {
  local host=${@: -2:1} args=${!#} body
  body=$(cat)
  bash -n <<<"$body" || return 1
  echo "$host $args" >> "$events"
  case "$args" in
    *preflight*) [[ $host != oj-judge || ${FAIL:-} != preflight ]] || return 1
      if [[ $host == oj-app ]]; then echo 10.0.4.16; else echo 10.0.0.13; fi ;;
    *keygen*) if [[ $host == oj-app ]]; then printf '%043d=\n' 1; else printf '%043d=\n' 2; fi ;;
    *verify*) [[ ${FAIL:-} != verify ]] || return 1 ;;
  esac
  return 0
}
export -f ssh
run() { bash scripts/lighthouse-wg.sh "$@"; }
run --check
[[ $(wc -l < "$events") == 2 ]]
if FAIL=preflight run --apply; then exit 1; fi
! grep -q keygen "$events" || exit 1
if FAIL=verify run --apply; then exit 1; fi
! grep -q persist "$events" || exit 1
run --apply
[[ $(grep -c persist "$events") == 2 ]]
grep -q 'oj-judge .*start .*10.0.4.16' "$events"
echo WG_TEST_OK
