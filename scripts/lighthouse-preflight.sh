#!/usr/bin/env bash
# 仅检查，不下载镜像，不读取凭据内容，不改防火墙。
set -euo pipefail
cd "$(dirname "$0")/.."
for role in app judge; do
  echo "=== oj-$role ==="
  ssh -T -o StrictHostKeyChecking=yes -o PreferredAuthentications=publickey \
    -o ConnectTimeout=10 -o ControlPath=none "oj-$role" "bash -seu -- $role" <<'REMOTE'
set -o pipefail
role=$1
peer=10.77.0.1
if [[ $role == app ]]; then peer=10.77.0.2; fi
sudo -n true
echo "SSH public key session OK"
sudo -n /usr/sbin/sshd -T -C "user=ubuntu,addr=${SSH_CONNECTION%% *},host=${SSH_CONNECTION%% *}" |
  grep -E '^(passwordauthentication|pubkeyauthentication|kbdinteractiveauthentication|permitrootlogin|port) '
echo "监听端口（不含回环和进程参数）"
sudo -n ss -H -lntu | awk '$5 !~ /^(127\.|\[::1\])/ {print $1,$5}' | sort -u
if command -v ufw >/dev/null; then sudo -n ufw status | sed -n '1p'; fi
sudo -n docker ps --format 'container={{.Names}} ports={{.Ports}}'
sudo -n stat -c 'cos.env %U:%G %a' /etc/myoj/cos.env
systemctl is-enabled wg-quick@wg0
ping -q -I wg0 -c 1 -W 4 "$peer" >/dev/null
echo 'WG_OK'
df -h / | tail -1
for url in https://registry-1.docker.io/v2/ https://auth.docker.io/token https://proxy.golang.org/ https://registry.npmjs.org/ https://dl-cdn.alpinelinux.org/alpine/; do
  if status=$(curl -q -sS -o /dev/null -w '%{http_code}' --connect-timeout 4 --max-time 8 "$url"); then
    echo "$url HTTP $status"
  else
    echo "$url UNREACHABLE"
  fi
done
REMOTE
done
echo PREFLIGHT_COLLECTED
