#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export tmp
ssh() {
  if [[ $* == *" -G "* || $1 == -G ]]; then echo 'hostname 192.0.2.1'; return; fi
  local body
  body=$(cat)
  bash -n <<<"$body" || return 1
  touch "$tmp/second"
  echo "remote sample"
}
ss() {
  local bytes=1000000
  if [[ -f $tmp/second ]]; then bytes=1600000; fi
  echo "ESTAB 0 32768 192.0.2.2:44567 192.0.2.1:22 cubic rtt:14.5/1 bytes_acked:$bytes bytes_retrans:2222 retrans:0/1"
}
export -f ssh ss
out=$(bash scripts/lighthouse-status.sh app)
[[ $out == *"bytes_acked=1000000"* && $out == *"bytes_acked=1600000"* && $out == *"send_q=32768"* ]]
[[ $out != *192.0.2.* && $out != *oj-judge* ]]
if bash scripts/lighthouse-status.sh bad 2>/dev/null; then exit 1; fi
echo STATUS_TEST_OK
