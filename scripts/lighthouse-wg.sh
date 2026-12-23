#!/usr/bin/env bash
# 仅管理这对专用新机的 wg0。私钥始终留在生成它的主机上。
set -euo pipefail
mode=${1:---check}
[[ $# -le 1 && ($mode == --check || $mode == --apply || $mode == --verify) ]] ||
  { echo '用法: bash scripts/lighthouse-wg.sh [--check|--apply|--verify]' >&2; exit 2; }

remote() {
  local node=$1
  shift
  echo "=== oj-$node / $1 ===" >&2
  ssh -o StrictHostKeyChecking=yes -o PasswordAuthentication=no -o ConnectTimeout=10 \
    "oj-$node" "sudo -n bash -seu -- $node $*" <<'REMOTE'
set -o pipefail
umask 077
role=$1
phase=$2
dir=/etc/wireguard
key=$dir/oj.key
conf=$dir/wg0.conf
marker="# myoj lighthouse $role"
if [[ $role == app ]]; then
  own=10.77.0.1; peer=10.77.0.2; cores=2
else
  own=10.77.0.2; peer=10.77.0.1; cores=4
fi
die() { echo "$*" >&2; exit 1; }
[[ $(nproc) == "$cores" ]] || die 'CPU 数与实例角色不符'
case "$phase" in
preflight)
  for cmd in wg wg-quick python3 ping ip; do command -v "$cmd" >/dev/null || die "缺少 $cmd"; done
  if [[ -e $conf || -L $conf ]]; then
    [[ ! -L $conf && -f $conf && $(head -n1 "$conf") == "$marker" && -s $key ]] || die '已有其他 wg0 配置，停止'
  elif ip link show wg0 >/dev/null 2>&1; then
    die '已有其他 wg0 接口，停止'
  fi
  if [[ $role == app ]] && ! ip link show wg0 >/dev/null 2>&1; then
    [[ -z $(ss -H -lun 'sport = :51820') ]] || die 'UDP 51820 已占用'
  fi
  python3 - <<'PY'
import ipaddress as ip, json, subprocess
def info(*args):
    return json.loads(subprocess.check_output(["ip","-j","-4",*args]))
net = ip.ip_network("10.77.0.0/30")
for r in info("route","show","table","all"):
    dst = r.get("dst","default")
    if dst != "default" and r.get("dev") != "wg0" and ip.ip_network(dst,strict=False).overlaps(net):
        raise SystemExit("隧道地址与现有路由冲突: "+dst)
[a] = [x["local"] for i in info("addr","show","dev","eth0") for x in i["addr_info"] if x["scope"]=="global"]
if ip.ip_address(a) not in ip.ip_network("10.0.0.0/8"):
    raise SystemExit("eth0 地址不符合预期")
print(a)
PY
  ;;
keygen)
  [[ -d $dir ]] || install -d -m 0700 "$dir"
  [[ ! -L $key ]] || die '密钥路径异常'
  if [[ ! -e $key ]]; then
    (set -C; wg genkey > "$key")
  fi
  [[ $(stat -c '%u:%a' "$key") == 0:600 ]] || die '请检查密钥权限'
  wg pubkey < "$key"
  ;;
start)
  pub=$3
  tmp=$(mktemp "$dir/.oj.XXXXXX")
  trap 'rm -f "$tmp"' EXIT
  {
    echo "$marker"
    echo '[Interface]'
    echo "Address = $own/30"
    if [[ $role == app ]]; then echo 'ListenPort = 51820'; fi
    printf 'PrivateKey = %s\n' "$(cat "$key")"
    echo '[Peer]'
    echo "PublicKey = $pub"
    echo "AllowedIPs = $peer/32"
    if [[ $role == judge ]]; then
      echo "Endpoint = $4:51820"
      echo 'PersistentKeepalive = 25'
    fi
  } > "$tmp"
  if [[ -e $conf ]]; then
    cmp -s "$tmp" "$conf" || die '配置不一致，未覆盖 wg0.conf'
  else
    ln "$tmp" "$conf"
  fi
  systemctl start wg-quick@wg0
  [[ $(wg show wg0 peers) == "$pub" ]] || die '运行中的对端不匹配'
  ;;
verify)
  systemctl is-active --quiet wg-quick@wg0 || die 'wg0 未启动'
  ping -I wg0 -c 3 -W 3 "$peer" || die '隧道未通，请检查应用机 UDP 51820 的内网来源规则'
  wg show wg0 latest-handshakes | awk 'NF==2 && $2>0 {ok=1} END {exit !ok}' || die '未完成握手'
  echo WG_OK
  ;;
persist)
  systemctl enable wg-quick@wg0
  if [[ $role == app ]]; then
    drop=/etc/systemd/system/docker.service.d
    [[ -d $drop ]] || install -d -m 0755 "$drop"
    settings=$'[Unit]\nRequires=wg-quick@wg0.service\nAfter=wg-quick@wg0.service'
    if [[ -e $drop/myoj.conf ]]; then
      [[ $(cat "$drop/myoj.conf") == "$settings" ]] || die '已有不同的 Docker 启动依赖，停止'
    else
      (set -C; printf '%s\n' "$settings" > "$drop/myoj.conf")
    fi
    systemctl daemon-reload
  fi
  ;;
esac
REMOTE
}

app=$(remote app preflight)
judge=$(remote judge preflight)
for addr in "$app" "$judge"; do
  [[ $addr =~ ^10[.][0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,3}$ ]] || exit 1
done
[[ $app != "$judge" ]] || exit 1
echo "oj-app=$app oj-judge=$judge"
if [[ $mode == --check ]]; then exit 0; fi
if [[ $mode == --apply ]]; then
  a=$(remote app keygen)
  j=$(remote judge keygen)
  for pub in "$a" "$j"; do [[ $pub =~ ^[a-zA-Z0-9+/]{43}=$ ]] || exit 1; done
  [[ $a != "$j" ]] || exit 1
  remote app start "$j"
  remote judge start "$a" "$app"
fi
remote judge verify
remote app verify
if [[ $mode == --apply ]]; then
  remote app persist
  remote judge persist
fi
echo WG_PAIR_OK
