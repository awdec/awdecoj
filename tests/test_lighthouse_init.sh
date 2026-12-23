#!/usr/bin/env bash
# 在本地替代 SSH 和提权命令，验证双机流程，无网络和软件安装。
set -euo pipefail
cd "$(dirname "$0")/.."
ssh() {
  local target=${@: -2:1} args=${!#} body
  body=$(cat)
  [[ $target != oj-judge || ${FAIL_CHECK:-0} == 0 ]] || return 7
  bash -n <<<"$body" || return 1
  [[ $args == *" install "* ]] || return 0
  # 仅模拟通过资源检查之后的安装阶段。
  [[ $body == *'# BEGIN_INSTALL'* ]] || return 1
  body=${body#*'# BEGIN_INSTALL'}
  [[ $body != *'download.docker.com'* ]] || return 1
  bash -seu -o pipefail <<<"$body"
}
sudo() {
  echo "$*"
  if [[ $* == 'docker compose run --help' ]]; then echo --env-from-file; fi
}
wg() { echo 'wg'; }
command() { if [[ $* == "-v docker" ]]; then return 1; fi; builtin command "$@"; }
dpkg-query() { [[ ${EXISTING:-} == "${!#}" ]] && echo installed || return 1; }
export -f ssh sudo wg dpkg-query command
run_init() { bash scripts/lighthouse-init.sh "$@"; }
[[ $(run_init --check) != *apt-get* ]]
if output=$(FAIL_CHECK=1 run_init --install); then exit 1; fi
[[ $output != *apt-get* ]]
output=$(run_init --install)
[[ $(grep -c 'docker.io docker-compose-v2 docker-buildx' <<<"$output") == 2 ]]
[[ $(grep -c INIT_OK <<<"$output") == 2 ]]
output=$(EXISTING=docker-ce run_init --install)
[[ $output != *docker.io* && $output == *INIT_OK* ]]
echo LIGHTHOUSE_INIT_TEST_OK
