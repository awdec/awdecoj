#!/usr/bin/env bash
# 先在两机验证独立公钥会话，逐机写入 SSH 配置和验证新连接。
set -euo pipefail
mode=${1:---check}
[[ $# -le 1 && ($mode == --check || $mode == --apply) ]] ||
  { echo '用法: bash scripts/lighthouse-ssh.sh [--check|--apply]' >&2; exit 2; }
token=$(cat /proc/sys/kernel/random/uuid)
run_node() {
  local phase=$1 role=$2
  echo "=== oj-$role / $phase ==="
  ssh -T -o StrictHostKeyChecking=yes -o PreferredAuthentications=publickey \
    -o ConnectTimeout=10 -o ControlPath=none -o ForwardAgent=no "oj-$role" \
    "bash -seu -- $phase $role $token" <<'REMOTE'
[[ $(id -un) == ubuntu ]]
sudo -n bash -seu -- "$@" "${SSH_CONNECTION%% *}" <<'ROOT'
set -o pipefail
phase=$1 role=$2 token=$3 addr=$4
expected=10.77.0.1
[[ $role == app ]] || expected=10.77.0.2
ip -4 -o addr show dev wg0 | grep -F " $expected/30 " >/dev/null
systemctl is-active --quiet ssh.service
/usr/sbin/sshd -t
config=/etc/ssh/sshd_config.d/00-00-myoj.conf
unit=myoj-ssh-$token
settings=$'# Managed by myoj\nPubkeyAuthentication yes\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no'
inspect() {
  /usr/sbin/sshd -T -C "user=$1,addr=$addr,host=$addr"
}
verify() {
  local login
  login=$(inspect ubuntu)
  grep -qx 'pubkeyauthentication yes' <<<"$login" &&
  grep -qx 'passwordauthentication no' <<<"$login" &&
  grep -qx 'kbdinteractiveauthentication no' <<<"$login" &&
  inspect root | grep -x 'permitrootlogin no' >/dev/null
}
if [[ -L $config || ( -e $config && ! -f $config ) ]]; then exit 1; fi
if [[ -f $config && $(cat "$config") != "$settings" ]]; then
  echo "已有不同配置，未修改 $config" >&2
  exit 1
fi
case "$phase" in
check)
  command -v systemd-run >/dev/null
  inspect ubuntu | grep -E '^(pubkeyauthentication|passwordauthentication|kbdinteractiveauthentication) '
  inspect root | grep '^permitrootlogin '
  echo SSH_KEY_OK
  ;;
stage)
  if [[ -f $config ]]; then
    verify
    echo '已有相同配置'
    exit 0
  fi
  # 同目录硬链接用于确认回退时只删除本次创建的文件。
  tmp="$config.$token"
  systemd-run --quiet --unit="$unit" --on-active=180s --timer-property=AccuracySec=1s \
    /bin/bash -ec 'if [[ "$1" -ef "$2" ]]; then rm -- "$1"; /usr/sbin/sshd -t && systemctl reload ssh.service; fi; rm -f -- "$2"' \
    rollback "$config" "$tmp"
  systemctl is-active --quiet "$unit.timer"
  (set -C; printf '%s\n' "$settings" > "$tmp")
  ln "$tmp" "$config"
  /usr/sbin/sshd -t
  verify
  systemctl reload ssh.service
  ;;
confirm)
  verify
  [[ -f $config ]]
  tmp="$config.$token"
  if [[ -e $tmp ]]; then
    [[ $config -ef $tmp ]]
    systemctl stop "$unit.timer"
    [[ $config -ef $tmp ]]
    rm -- "$tmp"
  fi
  verify
  echo SSH_HARDENED
  ;;
esac
ROOT
REMOTE
}
for role in app judge; do run_node check "$role"; done
if [[ $mode == --apply ]]; then
  for role in app judge; do
    run_node stage "$role"
    run_node confirm "$role"
  done
  echo SSH_PAIR_OK
fi
