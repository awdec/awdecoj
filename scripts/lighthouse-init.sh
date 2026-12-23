#!/usr/bin/env bash
# 从管理电脑执行。默认只读，只有 --install 才安装软件。
set -euo pipefail
mode=${1:---check}
case "$mode" in --check|--install) ;; *) echo '用法: bash scripts/lighthouse-init.sh [--check|--install]' >&2; exit 2;; esac
[[ $# -le 1 ]] || exit 2
run_node() {
  local node=$1 phase=$2 cores
  case "$node" in oj-app) cores=2;; oj-judge) cores=4;; esac
  echo "=== $node / $phase ==="
  ssh -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o PasswordAuthentication=no \
    "$node" "bash -seu -- $phase $cores" <<'REMOTE'
set -o pipefail
source /etc/os-release
printf '%s %s %s CPU=%s\n' "$(hostname)" "$PRETTY_NAME" "$(uname -m)" "$(nproc)"
[[ $(id -un) == ubuntu && $ID == ubuntu && $VERSION_ID == 24.04 && $(uname -m) == x86_64 && $(nproc) == "$2" ]] ||
  { echo '用户、系统或 CPU 与目标实例不符，停止。' >&2; exit 1; }
sudo -n true || { echo '需要 ubuntu 用户具有非交互 sudo 权限。' >&2; exit 1; }
[[ $(stat -fc %T /sys/fs/cgroup) == cgroup2fs ]]
for controller in cpu memory pids; do
  grep -qw "$controller" /sys/fs/cgroup/cgroup.controllers
done
ip -4 -br addr show dev eth0
df -h /
if [[ $1 == check ]]; then
  command -v docker || echo 'Docker 尚未安装'
  exit 0
fi
# BEGIN_INSTALL
# 使用实例已有的 Ubuntu 签名仓库，避免额外依赖 Docker 下载站。
packages=(ca-certificates curl wireguard-tools openssl netcat-openbsd)
installed() {
  [[ $(dpkg-query -W -f='${db:Status-Status}' "$1" 2>/dev/null) == installed ]]
}
if installed docker-ce || installed docker-ce-cli || installed containerd.io; then
  echo '检测到 Docker CE 系列，保留原有软件来源'
elif installed docker.io || ! command -v docker >/dev/null; then
  packages+=(docker.io docker-compose-v2 docker-buildx)
else
  echo '检测到其他来源的 Docker，跳过 Docker 安装并验证现有版本'
fi
sudo apt-get -o Acquire::Retries=3 update
sudo env DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-remove "${packages[@]}"
sudo systemctl enable --now docker
sudo docker info --format 'Docker={{.ServerVersion}} cgroup={{.CgroupVersion}}'
sudo docker compose version
sudo docker compose run --help | grep -F -- '--env-from-file' || { echo 'Compose 需要更新' >&2; exit 1; }
sudo docker buildx version
wg --version
echo INIT_OK
REMOTE
}
for host in oj-app oj-judge; do run_node "$host" check; done
if [[ $mode == --install ]]; then
  for host in oj-app oj-judge; do run_node "$host" install; done
fi
