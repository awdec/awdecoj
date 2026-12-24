#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for script in scripts/lighthouse-{pack,release,start,ops}.sh; do bash -n "$script"; done
for bad in v1.1.1 main; do
  if bash scripts/lighthouse-pack.sh "$bad" >/dev/null 2>&1; then exit 1; fi
done
bash scripts/lighthouse-release.sh --validate
if bash scripts/lighthouse-release.sh --unknown; then exit 1; fi
# bash -n 不会解析 SSH 的 heredoc 正文，需独立检查。
for section in PRE APP JUDGE VERIFY; do
  body=$(sed -n "/<<'$section'$/,/^$section$/p" scripts/lighthouse-release.sh | sed '1d;$d')
  [[ -n $body ]]
  bash -n <<<"$body"
done
echo RELEASE_SCRIPT_TEST_OK
